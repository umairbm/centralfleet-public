import { useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, IconButton, Notice, SectionHeader, Segmented, StepTitle, TextField, styles } from '../../components/ui';
import { DateField } from '../../components/date-field';
import { colors } from '../../design/theme';
import { errorMessage, useAuth } from '../../features/auth/provider';
import { useIsOnline } from '../../features/loads/queries';
import { useCustomerHome, useCustomerPreferences, useCustomerWrite, useSavedLocations } from '../../features/customer/queries';
import { prefillDealership, prefillStops } from '../../features/customer/preferences';
import { demoPricePreview } from '../../features/customer/demo';
import { FilterChips } from '../../features/customer/components';
import { appendFile, fileSize, pickFile, type PickedFile } from '../../features/carrier/pick-file';
import {
  MAX_PHONE_VEHICLES, PROVINCES, VEHICLE_TYPES, bookingProblems, combinePreviews, dateErrors, emptyStop, emptyVehicle, inquiryPayload,
  normalizePostalCode, phoneDigits, releaseCounts, releaseDone, sanitizeVin, stopErrors, stopFromLocation, typeCounts, typeFromDecode, vehicleErrors,
  type BookingForm, type PricePreview, type ReleaseChoice, type StopForm, type VehicleForm, type VehicleType,
} from '../../features/customer/booking';
import { moneyCad, quoteTotal, type CustomerQuote } from '../../api/customer';
import { localToday } from '../../lib/format';

import { t, tn } from '../../i18n';
type Section = 'dealership' | 'pickup' | 'delivery' | 'vehicles' | 'dates';
type InquiryResult = { inquiry_id: string; quote_id: string | null; customer_approval_required: boolean };
type Outcome = { quoteId: string | null; booked: boolean; priceChanged: boolean; releaseFailed: boolean; acceptError: string | null };
const RELEASE_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const RELEASE_MAX_BYTES = 10 * 1024 * 1024;

/**
 * Request transport (the web portal's "Book transport"). The phone sends the same request as the web:
 * one POST /api/portal/inquiries, sent once. When the lane already has a price for every vehicle the
 * customer can book at that price; the quote is accepted only if the server's price is the one shown.
 * The form lives in memory: leaving this screen discards it.
 */
export default function Book() {
  const { session, api } = useAuth(); const online = useIsOnline(); const home = useCustomerHome();
  const orgs = home.data?.organizations ?? [];
  // From "Get an estimate": both cities (and provinces) come filled in.
  const params = useLocalSearchParams<{ pickupCity?: string; pickupProvince?: string; deliveryCity?: string; deliveryProvince?: string }>();
  const [form, setForm] = useState<BookingForm>(() => ({ organizationId: '', pickup: fromParams(params.pickupCity, params.pickupProvince),
    delivery: fromParams(params.deliveryCity, params.deliveryProvince), vehicles: [emptyVehicle()], pickupDate: '', deliveryDate: '' }));
  const organizationId = form.organizationId || home.data?.active_organization_id || '';
  const locations = useSavedLocations(organizationId);
  // Booking defaults (Settings): the default dealership, then its default pickup/delivery addresses, filled
  // in once and only into empty fields, like the web. A failed preferences read just leaves the form empty.
  const prefs = useCustomerPreferences(); const [prefilled, setPrefilled] = useState({ org: false, stops: false });
  if (!prefilled.org && (prefs.isError || (prefs.data && home.data))) {
    setPrefilled(current => ({ ...current, org: true, stops: current.stops || prefs.isError }));
    const id = prefs.data ? prefillDealership(prefs.data.booking_defaults, orgs) : null;
    if (id) setForm(current => current.organizationId ? current : { ...current, organizationId: id });
  }
  if (prefilled.org && !prefilled.stops && prefs.data && (locations.data || locations.isError)) {
    setPrefilled(current => ({ ...current, stops: true }));
    const found = prefillStops(prefs.data.booking_defaults, organizationId, locations.data ?? []);
    const blank = (stop: StopForm) => !stop.address.trim() && !stop.city.trim() && !stop.savedLocationId;
    if (found.pickup || found.delivery) setForm(current => ({ ...current,
      pickup: found.pickup && blank(current.pickup) ? stopFromLocation(found.pickup) : current.pickup,
      delivery: found.delivery && blank(current.delivery) ? stopFromLocation(found.delivery) : current.delivery }));
  }
  // Release form files by vehicle key (the form state keeps only the choice and the file name).
  const [releases, setReleases] = useState<Record<string, PickedFile>>({});
  const [attempted, setAttempted] = useState(false); const [fileErrors, setFileErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ key: string; result: PricePreview } | null>(null); const [pricing, setPricing] = useState(false);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false); const [outcome, setOutcome] = useState<Outcome | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null); const [offsets] = useState(() => new Map<Section, number>());
  const at = (section: Section) => ({ onLayout: (e: { nativeEvent: { layout: { y: number } } }) => { offsets.set(section, e.nativeEvent.layout.y); } });
  const goTo = (section: Section) => scroll.current?.scrollTo({ y: Math.max(0, (offsets.get(section) ?? 0) - 12), animated: true });

  const today = localToday();
  const full = { ...form, organizationId };
  const problems = bookingProblems(full, today);
  const dates = dateErrors(form.pickupDate, form.deliveryDate, today);
  const priceKey = [form.pickup.city.trim().toLowerCase(), form.delivery.city.trim().toLowerCase(), form.vehicles.map(v => v.type).sort().join(',')].join('|');
  const currentPreview = preview?.key === priceKey ? preview.result : null;
  const priced = currentPreview?.kind === 'priced' ? currentPreview.total : null;

  const submit = useCustomerWrite<{ bookAt: number | null }, Outcome>({
    invalidate: [['quotes'], ['orders'], ['counts']],
    run: async (api, { bookAt }) => {
      // 1. The request itself: exactly once. Everything after it is a follow-up on a request that exists.
      const created = await api.write<InquiryResult>('POST', '/api/portal/inquiries', inquiryPayload(full));
      const quoteId = created.quote_id;
      let releaseFailed = false; let booked = false; let priceChanged = false; let acceptError: string | null = null;
      // One release form per car, sent with its VIN, before the price is accepted so each order made from
      // the quote gets its own car's release (the web's submitPortalBooking).
      if (quoteId) for (const vehicle of full.vehicles) {
        const file = vehicle.release === 'attach' ? releases[vehicle.key] : undefined;
        if (!file) continue;
        const data = new FormData(); data.append('document_type', 'vehicle_release'); data.append('vehicle_vin', sanitizeVin(vehicle.vin)); appendFile(data, 'file', file);
        try { await api.upload(`/api/portal/quotes/${encodeURIComponent(quoteId)}/documents`, data, t('The release form is already uploading.')); }
        catch { releaseFailed = true; } // Never reported as a failed booking: the request exists, resubmitting would duplicate it.
      }
      if (bookAt != null && quoteId && created.customer_approval_required) {
        try {
          const quote = (await api.get<{ quote: CustomerQuote }>(`/api/portal/quotes/${encodeURIComponent(quoteId)}`)).quote;
          const total = quoteTotal(quote);
          if (total != null && Math.abs(total - bookAt) < 0.01) {
            await api.write('POST', `/api/portal/quotes/${encodeURIComponent(quoteId)}/decision`, { action: 'accept', reason: null });
            booked = true;
          } else priceChanged = true;
        } catch (e) { acceptError = errorMessage(e); }
      }
      return { quoteId, booked, priceChanged, releaseFailed, acceptError };
    },
  });

  const update = (patch: Partial<BookingForm>) => { setForm(current => ({ ...current, ...patch })); };
  const setStop = (which: 'pickup' | 'delivery', patch: Partial<StopForm>) => setForm(current => ({ ...current, [which]: { ...current[which], ...patch, ...('savedLocationId' in patch ? {} : { savedLocationId: null }) } }));
  const setVehicle = (key: string, patch: Partial<VehicleForm>) => setForm(current => ({ ...current, vehicles: current.vehicles.map(v => v.key === key ? { ...v, ...patch } : v) }));

  async function checkPrice() {
    const counts = typeCounts(form.vehicles);
    if (!form.pickup.city.trim() || !form.delivery.city.trim() || counts.size === 0 || form.vehicles.some(v => !v.type)) {
      setPriceError(t('Enter both cities and every vehicle type first.')); return;
    }
    setPricing(true); setPriceError(null);
    const key = priceKey; const answers = new Map<string, { route_found: boolean; customer_rate?: number | null }>();
    try {
      // One small request per vehicle type (usually one), only when asked: never on every keystroke.
      for (const type of counts.keys()) {
        // Demo: a sample price on the device; nothing is sent.
        answers.set(type, session?.demo ? demoPricePreview(form.pickup.city, form.delivery.city, type)
          : await api!.write('POST', '/api/portal/quote-preview', { pickup_city: form.pickup.city.trim(), delivery_city: form.delivery.city.trim(), vehicle_type: type }));
      }
      setPreview({ key, result: combinePreviews(counts, answers) });
    } catch (e) { setPriceError(errorMessage(e)); } finally { setPricing(false); }
  }
  const setFileError = (key: string, message: string | null) => setFileErrors(current => {
    const next = { ...current }; if (message) next[key] = message; else delete next[key]; return next;
  });
  async function chooseRelease(key: string) {
    setFileError(key, null);
    try {
      const picked = await pickFile(RELEASE_TYPES);
      if (!picked) return;
      if (picked.size != null && picked.size > RELEASE_MAX_BYTES) throw new Error(t('The release form must be 10 MB or smaller.'));
      setReleases(current => ({ ...current, [key]: picked })); setVehicle(key, { release: 'attach', releaseFileName: picked.name });
    } catch (e) { setFileError(key, errorMessage(e)); }
  }
  /** One release that lists every VIN: give the same file to each car. */
  function releaseForAll(key: string) {
    const file = releases[key]; if (!file) return;
    setReleases(Object.fromEntries(form.vehicles.map(v => [v.key, file]))); setFileErrors({});
    setForm(current => ({ ...current, vehicles: current.vehicles.map(v => ({ ...v, release: 'attach', releaseFileName: file.name })) }));
  }
  function chooseReleaseOption(key: string, value: Exclude<ReleaseChoice, null>) {
    setFileError(key, null);
    if (value === 'not_required') {
      setReleases(current => { const next = { ...current }; delete next[key]; return next; });
      setVehicle(key, { release: value, releaseFileName: null });
    } else setVehicle(key, { release: value, releaseFileName: releases[key]?.name ?? null });
  }
  const counts = releaseCounts(form.vehicles);
  function review() {
    setAttempted(true);
    if (problems.length) { goTo(problems[0].section); return; }
    setConfirming(true);
  }
  async function send() {
    const result = await submit.submit({ bookAt: priced });
    setConfirming(false);
    if (result) setOutcome(result);
  }

  if (session?.accountType !== 'customer') return <View style={styles.page}><Notice tone="info" message={t('Requesting transport is available to customer accounts.')} /></View>;
  if (outcome) return <Done outcome={outcome} demo={submit.demo} />;
  if (home.isPending) return <ScrollView contentContainerStyle={styles.page}><CardSkeleton /><CardSkeleton /></ScrollView>;

  const vehiclesFull = form.vehicles.length >= MAX_PHONE_VEHICLES;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <ScrollView ref={scroll} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!online && <Notice tone="warning" message={t('You are offline. You can fill in the form; reconnect before sending it.')} />}
      <AppText tone="muted">{t('Tell us what to move and where. If we already have a price for this route you can book right away; otherwise our team sends you a quote.')}</AppText>

      {orgs.length > 1 && <View {...at('dealership')} style={{ gap: 8 }}>
        <SectionHeader title={t('Dealership')} />
        <FilterChips options={orgs.map(org => ({ value: org.id, label: org.company_name }))} value={organizationId}
          onChange={value => { update({ organizationId: value }); setForm(current => ({ ...current, pickup: current.pickup.savedLocationId ? emptyStop() : current.pickup, delivery: current.delivery.savedLocationId ? emptyStop() : current.delivery })); }} />
      </View>}

      <View {...at('pickup')}><StopFields title={t('Pickup')} number={1} stop={form.pickup} attempted={attempted} locations={locations.data ?? []} onChange={patch => setStop('pickup', patch)} /></View>
      <View {...at('delivery')}><StopFields title={t('Delivery')} number={2} stop={form.delivery} attempted={attempted} locations={locations.data ?? []} onChange={patch => setStop('delivery', patch)} /></View>

      <View {...at('vehicles')} style={{ gap: 12 }}>
        <StepTitle number={3} title={t('Vehicles ({0})', [form.vehicles.length])} done={form.vehicles.every(v => !Object.keys(vehicleErrors(v)).length && releaseDone(v))} />
        <AppText tone="muted">{t('The lot may ask the driver for a release form. For each vehicle, attach it or tell us it is not needed.')}</AppText>
        {form.vehicles.map((vehicle, index) => <VehicleFields key={vehicle.key} index={index} vehicle={vehicle} attempted={attempted}
          onChange={patch => setVehicle(vehicle.key, patch)} onRemove={form.vehicles.length > 1 ? () => update({ vehicles: form.vehicles.filter(v => v.key !== vehicle.key) }) : undefined}
          release={releases[vehicle.key] ?? null} fileError={fileErrors[vehicle.key] ?? null}
          onReleaseOption={value => chooseReleaseOption(vehicle.key, value)} onChooseRelease={() => void chooseRelease(vehicle.key)}
          onReleaseForAll={form.vehicles.length > 1 && releases[vehicle.key] ? () => releaseForAll(vehicle.key) : undefined} />)}
        <Button title={t('Add another vehicle')} icon="add-outline" secondary disabled={vehiclesFull} onPress={() => update({ vehicles: [...form.vehicles, emptyVehicle()] })} />
        {vehiclesFull && <AppText tone="caption">{t('Up to {0} vehicles per request on the phone. For more, send a second request or use the web portal.', [MAX_PHONE_VEHICLES])}</AppText>}
      </View>

      <View {...at('dates')} style={{ gap: 12 }}>
        <StepTitle number={4} title={t('Dates (optional)')} done={!dates.pickup && !dates.delivery} />
        <Card style={{ gap: 12 }}>
          <DateField label={t('Pickup from')} value={form.pickupDate} minimumDate={today} onChange={value => update({ pickupDate: value, deliveryDate: form.deliveryDate && form.deliveryDate < value ? '' : form.deliveryDate })} />
          <DateField label={t('Delivery by')} value={form.deliveryDate} minimumDate={form.pickupDate || today} onChange={value => update({ deliveryDate: value })} />
          {Boolean(form.pickupDate || form.deliveryDate) && <Button compact variant="ghost" title={t('Clear dates')} onPress={() => update({ pickupDate: '', deliveryDate: '' })} />}
          {attempted && Boolean(dates.pickup || dates.delivery) && <Notice error message={(dates.pickup ?? dates.delivery)!} />}
        </Card>
      </View>

      <SectionHeader title={t('Price')} />
      <Card style={{ gap: 10 }}>
        {currentPreview?.kind === 'priced' ? <>
          <AppText tone="title">{moneyCad(currentPreview.total)}</AppText>
          <AppText tone="muted">{tn(form.vehicles.length, 'Our price for {1} → {2}, {0} vehicle, before tax. Booking at this price creates your order.', 'Our price for {1} → {2}, {0} vehicles, before tax. Booking at this price creates your order.', [form.pickup.city.trim(), form.delivery.city.trim()])}</AppText>
        </> : currentPreview ? <AppText tone="muted">{currentPreview.kind === 'unpriced'
          ? t('We run this route but need to confirm the price. Send the request and our team will send you a quote, usually the same business day.')
          : t('This is a new route for us. Send the request and our team will find a carrier and send you a quote.')}</AppText>
          : <AppText tone="muted">{t('Check whether we already have a price for this route. Nothing is sent to our team until you tap Send.')}</AppText>}
        {priceError && <Notice error message={priceError} />}
        <Button title={currentPreview ? t('Check price again') : t('Check price')} secondary icon="pricetag-outline" busy={pricing} disabled={pricing || !online} onPress={() => void checkPrice()} />
      </Card>

      {attempted && problems.length > 0 && <Notice tone="warning" title={t('Almost there')} message={t('Tap an item to go to it.')}>
        {problems.map((problem, index) => <Button key={index} compact variant="ghost" title={problem.message} onPress={() => goTo(problem.section)} />)}
      </Notice>}
      {form.vehicles.length > 1 && <AppText tone="caption">{t('Release forms: {0}', [[counts.attached && t('{0} attached', [counts.attached]), counts.notRequired && t('{0} not required', [counts.notRequired]),
        counts.missing && t('{0} still to choose', [counts.missing])].filter(Boolean).join(' · ')])}</AppText>}
      {submit.error && <Notice error message={submit.unknown ? t('{0} Open Quotes and check for your request before sending it again.', [submit.error]) : submit.error} />}
      {submit.unknown ? <Button title={t('Open my quotes')} secondary onPress={() => router.replace({ pathname: '/(workspace)/(tabs)/quotes', params: { filter: 'active' } })} />
        : <Button title={priced != null ? t('Book for {0}', [moneyCad(priced)]) : t('Send request')} icon="send-outline" busy={submit.pending} disabled={submit.pending || !online} onPress={review} />}

      <ConfirmDialog visible={confirming} busy={submit.pending} title={priced != null ? t('Book this transport?') : t('Send this request?')}
        confirmLabel={priced != null ? t('Book now') : t('Send request')}
        message={priced != null
          ? tn(form.vehicles.length, 'You agree to {1} before tax for {0} vehicle, {2} → {3}. Your order is created right away.', 'You agree to {1} before tax for {0} vehicles, {2} → {3}. Your order is created right away.', [moneyCad(priced), form.pickup.city.trim(), form.delivery.city.trim()])
          : tn(form.vehicles.length, 'Our team prices {0} vehicle, {1} → {2}, and sends you a quote to accept.', 'Our team prices {0} vehicles, {1} → {2}, and sends you a quote to accept.', [form.pickup.city.trim(), form.delivery.city.trim()])}
        onCancel={() => setConfirming(false)} onConfirm={() => void send()} />
    </ScrollView>
  </KeyboardAvoidingView>;
}

/** A stop with only the city and province from the estimator (anything unexpected is ignored). */
function fromParams(city?: string, province?: string): StopForm {
  const stop = emptyStop();
  const cleanCity = typeof city === 'string' ? city.trim().slice(0, 100) : '';
  const cleanProvince = typeof province === 'string' && (PROVINCES as readonly string[]).includes(province) ? province : stop.province;
  return cleanCity ? { ...stop, city: cleanCity, province: cleanProvince } : stop;
}

function StopFields({ title, number, stop, attempted, locations, onChange }: {
  title: string; number: number; stop: StopForm; attempted: boolean; locations: ReturnType<typeof useSavedLocations>['data'] & object; onChange(patch: Partial<StopForm>): void;
}) {
  const errors = attempted ? stopErrors(stop) : {};
  return <View style={{ gap: 12 }}>
    <StepTitle number={number} title={title} done={!Object.keys(stopErrors(stop)).length} />
    {locations.length > 0 && <>
      <AppText tone="caption">{t('Saved addresses')}</AppText>
      <FilterChips options={locations.slice(0, 12).map(location => ({ value: location.id, label: location.name }))} value={stop.savedLocationId ?? ''}
        onChange={id => { const location = locations.find(item => item.id === id); if (location) onChange(stopFromLocation(location)); }} />
    </>}
    <Card style={{ gap: 12 }}>
      <TextField label={t('Street address')} value={stop.address} onChangeText={address => onChange({ address })} error={errors.address} maxLength={300} autoComplete="street-address" />
      <View style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
        <View style={{ flex: 2 }}><TextField label={t('City')} value={stop.city} onChangeText={city => onChange({ city })} error={errors.city} maxLength={100} /></View>
        <View style={{ flex: 1 }}><TextField label={t('Postal code')} value={stop.postalCode} autoCapitalize="characters" maxLength={7}
          onChangeText={postalCode => onChange({ postalCode })} onBlur={() => onChange({ postalCode: normalizePostalCode(stop.postalCode) })} error={errors.postalCode} /></View>
      </View>
      <AppText tone="caption">{t('Province')}</AppText>
      <FilterChips options={PROVINCES.map(p => ({ value: p, label: p }))} value={stop.province} onChange={province => onChange({ province })} />
      <TextField label={t('Contact name')} value={stop.contactName} onChangeText={contactName => onChange({ contactName })} error={errors.contactName} maxLength={150} />
      <TextField label={t('Contact phone')} value={stop.contactPhone} keyboardType="phone-pad" onChangeText={value => onChange({ contactPhone: phoneDigits(value) })} error={errors.contactPhone} maxLength={11} />
      <TextField label={t('Notes for the driver (optional)')} value={stop.notes} onChangeText={notes => onChange({ notes })} maxLength={2000} multiline placeholder={t('Gate code, hours, who has the keys')} />
    </Card>
  </View>;
}

function VehicleFields({ index, vehicle, attempted, onChange, onRemove, release, fileError, onReleaseOption, onChooseRelease, onReleaseForAll }: {
  index: number; vehicle: VehicleForm; attempted: boolean; onChange(patch: Partial<VehicleForm>): void; onRemove?: () => void;
  release: PickedFile | null; fileError: string | null; onReleaseOption(value: Exclude<ReleaseChoice, null>): void; onChooseRelease(): void; onReleaseForAll?: () => void;
}) {
  const { api, session } = useAuth(); const [decoding, setDecoding] = useState(false); const [note, setNote] = useState<string | null>(null);
  const errors = attempted ? vehicleErrors(vehicle) : {};
  const vin = sanitizeVin(vehicle.vin);
  async function decode() {
    if (session?.demo && vin.length === 17) { setNote(t('Demo preview: VIN look-up works when you sign in. Enter the details below.')); return; }
    if (!api || vin.length !== 17 || decoding) return;
    setDecoding(true); setNote(null);
    try {
      const found = await api.get<{ year: string | null; make: string | null; model: string | null; vehicle_type: string | null }>('/api/portal/vin/decode?vin=' + vin);
      const type = typeFromDecode(found.vehicle_type);
      onChange({ year: found.year || vehicle.year, make: found.make || vehicle.make, model: found.model || vehicle.model, ...(type ? { type } : {}) });
      setNote(found.make ? t('Filled in from the VIN. Check the details.') : t('No details found for this VIN. Enter them below.'));
    } catch { setNote(t('Could not look up this VIN. Enter the details below.')); } finally { setDecoding(false); }
  }
  return <Card style={{ gap: 12 }}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <AppText tone="label">{t('Vehicle {0}', [index + 1])}</AppText>
      {onRemove && <IconButton icon="trash-outline" label={t('Remove vehicle {0}', [index + 1])} onPress={onRemove} color={colors.danger} />}
    </View>
    <View style={[styles.row, { gap: 10, alignItems: 'flex-end' }]}>
      <View style={{ flex: 1 }}><TextField label={t('VIN')} value={vehicle.vin} autoCapitalize="characters" autoCorrect={false} maxLength={17}
        onChangeText={value => onChange({ vin: sanitizeVin(value) })} error={errors.vin} hint={vin.length ? `${vin.length}/17` : undefined} /></View>
      <Button compact secondary title={t('Look up')} icon="search-outline" busy={decoding} disabled={vin.length !== 17 || decoding} onPress={() => void decode()} />
    </View>
    {note && <AppText tone="caption">{note}</AppText>}
    <View style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
      <View style={{ flex: 1 }}><TextField label={t('Year')} value={vehicle.year} keyboardType="number-pad" maxLength={4} onChangeText={year => onChange({ year: year.replace(/\D/g, '') })} error={errors.year} /></View>
      <View style={{ flex: 2 }}><TextField label={t('Make')} value={vehicle.make} maxLength={50} onChangeText={make => onChange({ make })} error={errors.make} /></View>
    </View>
    <View style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
      <View style={{ flex: 2 }}><TextField label={t('Model')} value={vehicle.model} maxLength={100} onChangeText={model => onChange({ model })} error={errors.model} /></View>
      <View style={{ flex: 1 }}><TextField label={t('Colour (optional)')} value={vehicle.color} maxLength={50} onChangeText={color => onChange({ color })} /></View>
    </View>
    <AppText tone="caption">{errors.type ? t('Vehicle type · required') : t('Vehicle type')}</AppText>
    <FilterChips<VehicleType | ''> options={VEHICLE_TYPES.map(item => ({ value: item.value, label: item.label }))} value={vehicle.type} onChange={type => onChange({ type })} />
    {errors.type && <AppText style={{ color: colors.danger, fontSize: 13 }}>{errors.type}</AppText>}
    <Segmented<VehicleForm['condition']> label={t('Does it run and drive?')} value={vehicle.condition} onChange={condition => onChange({ condition })}
      options={[{ value: 'running', label: t('Runs and drives') }, { value: 'non_running', label: t('Does not run') }]} />
    <AppText tone="caption">{t('Release form for this vehicle')}</AppText>
    <Segmented<Exclude<ReleaseChoice, null>> label={t('Release form')} value={vehicle.release ?? ('' as never)} onChange={onReleaseOption}
      options={[{ value: 'attach', label: t('Attach form') }, { value: 'not_required', label: t('Not required') }]} />
    {vehicle.release === 'attach' && <Button title={release ? t('Replace: {0}', [release.name]) : t('Choose PDF or photo')} secondary icon="attach-outline" onPress={onChooseRelease} />}
    {vehicle.release === 'attach' && release && <AppText tone="caption">{release.name}{release.size ? ` · ${fileSize(release.size)}` : ''}</AppText>}
    {vehicle.release === 'attach' && onReleaseForAll && <Button compact variant="ghost" icon="copy-outline" title={t('Use this form for every vehicle')} onPress={onReleaseForAll} />}
    {fileError && <Notice error message={fileError} />}
    {attempted && !releaseDone(vehicle) && !fileError && <AppText style={{ color: colors.danger, fontSize: 13 }}>{vehicle.release === 'attach' ? t('Attach the release form, or choose "Not required".') : t('Choose one option for the release form.')}</AppText>}
  </Card>;
}

function Done({ outcome, demo }: { outcome: Outcome; demo: boolean }) {
  const openQuote = () => outcome.quoteId
    ? router.replace({ pathname: '/(workspace)/quotes/[id]', params: { id: outcome.quoteId } })
    : router.replace({ pathname: '/(workspace)/(tabs)/quotes', params: { filter: 'active' } });
  return <ScrollView contentContainerStyle={styles.page}>
    <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 28 }}>
      <Ionicons name="checkmark-circle" size={56} color={colors.success} accessible={false} />
      <AppText tone="heading" style={{ textAlign: 'center' }}>{demo ? t('Demo only') : outcome.booked ? t('Transport booked') : t('Request sent')}</AppText>
      <AppText tone="muted" style={{ textAlign: 'center' }}>{demo ? t('Nothing was sent.') : outcome.booked
        ? t('Your order is created. We will confirm the pickup with you.')
        : outcome.priceChanged ? t('The price changed while you were booking, so nothing was accepted. Review the new price in the quote.')
        : t('Our team will send you a price. You will find it under Quotes.')}{outcome.quoteId ? t(' Reference {0}.', [outcome.quoteId]) : ''}</AppText>
    </Card>
    {outcome.acceptError && <Notice tone="warning" message={t('Your request was sent, but booking at the price could not be confirmed ({0}). Open the quote to accept it.', [outcome.acceptError])} />}
    {outcome.releaseFailed && <Notice tone="warning" message={t('Your request was sent, but the release form did not upload. Email it to orders@centralfleet.ca with the reference, or attach it on the web portal.')} />}
    <Button title={outcome.booked ? t('See my orders') : t('Open the quote')} onPress={outcome.booked ? () => router.replace({ pathname: '/(workspace)/(tabs)/orders', params: { filter: 'active' } }) : openQuote} />
    <Button title={t('Back to Today')} secondary onPress={() => router.replace('/(workspace)/(tabs)/overview')} />
  </ScrollView>;
}
