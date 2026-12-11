// Editing forms on the staff customer and carrier profiles (admin portal plan, phase 5): customer details, contacts
// (customer and carrier), customer addresses and carrier document upload. Each opens inline under its section.
import { useState } from 'react';
import { Platform, View } from 'react-native';
import { AppText, Button, Card, ConfirmDialog, Notice, Segmented, TextField, styles } from '../../components/ui';
import { colors } from '../../design/theme';
import { FilterChips } from '../customer/components';
import { errorMessage } from '../auth/provider';
import { capturePhoto } from '../loads/capture-photo';
import { appendFile, pickFile, type PickedFile, fileSize } from '../carrier/pick-file';
import { useStaffWrite } from './queries';
import { WriteOutcome } from './order-actions';
import { carrierDocumentLabel } from '../../api/staff-carrier-profile';
import { CUSTOMER_TYPES, customerPath, customerTypeLabel, PAYMENT_TERMS, termsLabel, type CustomerDetail, type CustomerLocationRow, type PaymentTerms } from '../../api/staff-customers';
import {
  addressBody, addressForm, addressProblems, blankAddress, blankContact, CARRIER_CONTACT_ROLES, carrierContactAddPath, carrierContactPath, carrierDocumentsUploadPath,
  contactCreateBody, contactEditBody, contactProblems, CUSTOMER_CONTACT_ROLES, customerContactAddPath, customerContactPath, customerEditBody, customerEditForm,
  customerEditProblems, customerLocationAddPath, customerLocationPath, DOCUMENT_FILE_TYPES, documentNeedsExpiry, documentProblem, PROVINCE_OPTIONS,
  UPLOAD_DOCUMENT_TYPES, type AddressForm, type ContactForm, type CustomerEditForm, type UploadDocumentType,
} from '../../api/staff-records';
import { words } from '../../api/staff';

import { t } from '../../i18n';

const Actions = ({ busy, saveLabel, onSave, onCancel, extra }: { busy: boolean; saveLabel: string; onSave(): void; onCancel(): void; extra?: React.ReactNode }) =>
  <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
    <Button compact title={busy ? t('Saving…') : saveLabel} icon="checkmark" busy={busy} disabled={busy} onPress={onSave} />
    <Button compact variant="ghost" title={t('Cancel')} disabled={busy} onPress={onCancel} />
    {extra}
  </View>;

// ---------------------------------------------------------------------------------------------
// Customer details

export function CustomerDetailsEditor({ customer, onClose }: { customer: CustomerDetail; onClose(): void }) {
  const [before] = useState(() => customerEditForm(customer)); const [form, setForm] = useState<CustomerEditForm>(before); const [tried, setTried] = useState(false);
  const set = <K extends keyof CustomerEditForm>(key: K) => (value: CustomerEditForm[K]) => setForm(prev => ({ ...prev, [key]: value }));
  const problems = tried ? customerEditProblems(form) : {};
  const save = useStaffWrite<Record<string, unknown>>({ run: (api, body) => api.write('PUT', customerPath(customer.id), body), success: () => null });
  async function submit() {
    setTried(true); save.reset();
    if (Object.keys(customerEditProblems(form)).length) return;
    const body = customerEditBody(before, form); if (!body) { onClose(); return; }
    if (await save.submit(body) !== undefined) onClose();
  }
  return <Card style={{ gap: 12 }} testID="customer-edit">
    <AppText tone="subheading">{t('Edit details')}</AppText>
    <TextField label={t('Business name')} value={form.company} onChangeText={set('company')} error={problems.company} maxLength={200} editable={!save.pending} />
    <AppText tone="label">{t('Type')}</AppText>
    <FilterChips options={CUSTOMER_TYPES.map(value => ({ value, label: customerTypeLabel(value) }))} value={form.type} onChange={set('type')} />
    <TextField label={t('Main contact name')} value={form.name} onChangeText={set('name')} error={problems.name} editable={!save.pending} autoComplete="off" />
    <TextField label={t('Main contact email')} value={form.email} onChangeText={set('email')} error={problems.email} keyboardType="email-address" autoCapitalize="none"
      autoCorrect={false} editable={!save.pending} autoComplete="off" />
    <TextField label={t('Main contact phone')} value={form.phone} onChangeText={set('phone')} error={problems.phone} keyboardType="phone-pad" editable={!save.pending} autoComplete="off" />
    <TextField label={t('Invoices to (optional)')} value={form.billingEmail} onChangeText={set('billingEmail')} error={problems.billingEmail} keyboardType="email-address"
      autoCapitalize="none" autoCorrect={false} editable={!save.pending} autoComplete="off" hint={t('Leave empty to send invoices to the main contact.')} />
    <AppText tone="label">{t('Payment terms')}</AppText>
    <FilterChips<PaymentTerms> options={PAYMENT_TERMS.map(value => ({ value, label: termsLabel(value) }))} value={form.terms} onChange={set('terms')} />
    {form.terms !== before.terms && <Notice tone="warning" message={t('New terms also update their accounting contact and the due dates of their open invoices.')} />}
    <AppText tone="label">{t('Night drop-off OK?')}</AppText>
    <Segmented label={t('Night drop-off OK?')} value={form.night} onChange={set('night')} disabled={save.pending}
      options={[{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('Daytime only') }, { value: 'unknown', label: t('Didn’t ask') }]} />
    <TextField label={t('Internal note')} value={form.notes} onChangeText={set('notes')} error={problems.notes} multiline maxLength={2000} editable={!save.pending}
      hint={t('For the team. The customer does not see it.')} />
    {tried && Object.keys(problems).length > 0 && <Notice error message={t('Fill in the fields marked in red.')} />}
    <WriteOutcome write={save} onRefresh={onClose} />
    <Actions busy={save.pending} saveLabel={t('Save details')} onSave={() => void submit()} onCancel={onClose} />
  </Card>;
}

// ---------------------------------------------------------------------------------------------
// Contacts (customer or carrier)

export type EditableContact = { id: number; name: string | null; role: string | null; email: string | null; phone: string | null; is_primary: boolean; language?: 'en' | 'fr' };
type ContactOwner = { kind: 'customer' | 'carrier'; id: string; portal?: boolean };

const toForm = (c: EditableContact): ContactForm => ({ name: c.name ?? '', email: c.email ?? '', phone: c.phone ?? '', role: c.role ?? 'other', primary: c.is_primary, language: c.language ?? 'en' });

export function ContactEditor({ owner, contact, onClose }: { owner: ContactOwner; contact: EditableContact | null; onClose(): void }) {
  const customer = owner.kind === 'customer';
  const [before] = useState<ContactForm>(() => contact ? toForm(contact) : blankContact(customer ? 'operations' : 'dispatch'));
  const [form, setForm] = useState<ContactForm>(before); const [tried, setTried] = useState(false); const [confirmRemove, setConfirmRemove] = useState(false);
  const set = <K extends keyof ContactForm>(key: K) => (value: ContactForm[K]) => setForm(prev => ({ ...prev, [key]: value }));
  const problems = tried ? contactProblems(form) : {};
  const roles: string[] = [...(customer ? CUSTOMER_CONTACT_ROLES : CARRIER_CONTACT_ROLES)];
  if (!roles.includes(form.role)) roles.unshift(form.role);
  const one = (id: number) => customer ? customerContactPath(owner.id, id) : carrierContactPath(owner.id, id);
  const save = useStaffWrite<ContactForm, { invite_email?: { attempted: number; sent: number; failed: number } }>({
    run: (api, value) => contact ? api.write('PUT', one(contact.id), contactEditBody(before, value, customer) ?? {})
      : api.write('POST', customer ? customerContactAddPath(owner.id) : carrierContactAddPath(owner.id), contactCreateBody(value)),
    success: out => out?.invite_email?.failed ? t('Contact saved, but the portal email could not be sent.') : null,
  });
  const remove = useStaffWrite<number>({ run: (api, id) => api.write('DELETE', one(id)), success: () => null });
  const busy = save.pending || remove.pending;

  async function submit() {
    setTried(true); save.reset(); remove.reset();
    if (Object.keys(contactProblems(form)).length) return;
    if (contact && !contactEditBody(before, form, customer)) { onClose(); return; }
    const out = await save.submit(form);
    if (out !== undefined && !out?.invite_email?.failed) onClose();
  }
  async function doRemove() { if (contact && await remove.submit(contact.id) !== undefined) { setConfirmRemove(false); onClose(); } }

  return <Card style={{ gap: 12 }} testID="contact-edit">
    <AppText tone="subheading">{contact ? t('Edit contact') : t('Add a contact')}</AppText>
    <TextField label={t('Name')} value={form.name} onChangeText={set('name')} error={problems.name} editable={!busy} autoComplete="off" />
    <TextField label={t('Email')} value={form.email} onChangeText={set('email')} error={problems.email} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
      editable={!busy} autoComplete="off" />
    <TextField label={t('Phone (optional)')} value={form.phone} onChangeText={set('phone')} error={problems.phone} keyboardType="phone-pad" editable={!busy} autoComplete="off" />
    <AppText tone="label">{t('Role')}</AppText>
    <FilterChips options={roles.map(value => ({ value, label: words(value) }))} value={form.role} onChange={set('role')} />
    {customer && contact && <>
      <AppText tone="label">{t('Language for their emails')}</AppText>
      <Segmented label={t('Language for their emails')} value={form.language} onChange={set('language')} disabled={busy}
        options={[{ value: 'en', label: t('English') }, { value: 'fr', label: t('French') }]} />
    </>}
    {!before.primary && <Segmented label={t('Main contact')} value={form.primary ? 'yes' : 'no'} onChange={v => set('primary')(v === 'yes')} disabled={busy}
      options={[{ value: 'no', label: t('Extra contact') }, { value: 'yes', label: t('Make main contact') }]} />}
    {!contact && customer && owner.portal && <Notice tone="info" message={t('Their portal is on, so this contact gets an email with their portal login.')} />}
    {!contact && !customer && <Notice tone="info" message={t('Use an email that is not a customer login.')} />}
    {tried && Object.keys(problems).length > 0 && <Notice error message={t('Fill in the fields marked in red.')} />}
    <WriteOutcome write={save} onRefresh={onClose} />
    <WriteOutcome write={remove} onRefresh={onClose} />
    <Actions busy={busy} saveLabel={contact ? t('Save contact') : t('Add contact')} onSave={() => void submit()} onCancel={onClose}
      extra={contact ? <Button compact variant="danger" title={t('Remove')} icon="trash-outline" disabled={busy} onPress={() => { save.reset(); remove.reset(); setConfirmRemove(true); }} /> : null} />
    {confirmRemove && contact && <ConfirmDialog visible title={t('Remove this contact?')} destructive busy={remove.pending} confirmLabel={t('Remove')}
      message={contact.is_primary ? t('They are the main contact: the next contact becomes the main one. Their login stops working if they have no other account.')
        : t('They come off this account. Their login stops working if they have no other account.')}
      onConfirm={() => void doRemove()} onCancel={() => setConfirmRemove(false)}>
      <AppText style={{ fontWeight: '600' }}>{[contact.name, contact.email].filter(Boolean).join(' · ')}</AppText>
      <WriteOutcome write={remove} onRefresh={() => setConfirmRemove(false)} />
    </ConfirmDialog>}
  </Card>;
}

// ---------------------------------------------------------------------------------------------
// Customer addresses

export function AddressEditor({ customerId, location, onClose }: { customerId: string; location: CustomerLocationRow | null; onClose(): void }) {
  const [form, setForm] = useState<AddressForm>(() => location ? addressForm(location) : blankAddress()); const [tried, setTried] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const set = <K extends keyof AddressForm>(key: K) => (value: AddressForm[K]) => setForm(prev => ({ ...prev, [key]: value }));
  const problems = tried ? addressProblems(form) : {};
  const save = useStaffWrite<AddressForm>({ run: (api, value) => location ? api.write('PUT', customerLocationPath(customerId, location.id), addressBody(value))
    : api.write('POST', customerLocationAddPath(customerId), addressBody(value)), success: () => null });
  const remove = useStaffWrite<string>({ run: (api, id) => api.write('DELETE', customerLocationPath(customerId, id)), success: () => null });
  const busy = save.pending || remove.pending;
  async function submit() {
    setTried(true); save.reset(); remove.reset();
    if (Object.keys(addressProblems(form)).length) return;
    if (await save.submit(form) !== undefined) onClose();
  }
  async function doRemove() { if (location && await remove.submit(location.id) !== undefined) { setConfirmRemove(false); onClose(); } }
  return <Card style={{ gap: 12 }} testID="address-edit">
    <AppText tone="subheading">{location ? t('Edit address') : t('Add an address')}</AppText>
    <TextField label={t('Name')} value={form.name} onChangeText={set('name')} error={problems.name} editable={!busy} placeholder={t('Main lot')} maxLength={100} />
    <TextField label={t('Street address')} value={form.address} onChangeText={set('address')} error={problems.address} editable={!busy} />
    <TextField label={t('City')} value={form.city} onChangeText={set('city')} error={problems.city} editable={!busy} />
    <AppText tone="label">{t('Province')}</AppText>
    <FilterChips options={PROVINCE_OPTIONS} value={form.province.toUpperCase()} onChange={set('province')} />
    {problems.province && <AppText tone="caption" style={{ color: colors.danger }}>{problems.province}</AppText>}
    <TextField label={t('Postal code')} value={form.postal} onChangeText={set('postal')} error={problems.postal} maxLength={7} autoCapitalize="characters" autoCorrect={false} editable={!busy} />
    <TextField label={t('Contact on site (optional)')} value={form.contactName} onChangeText={set('contactName')} editable={!busy} autoComplete="off" />
    <TextField label={t('Site phone (optional)')} value={form.contactPhone} onChangeText={set('contactPhone')} error={problems.contactPhone} keyboardType="phone-pad" editable={!busy} autoComplete="off" />
    {!location?.is_default && <Segmented label={t('Default address')} value={form.isDefault ? 'yes' : 'no'} onChange={v => set('isDefault')(v === 'yes')} disabled={busy}
      options={[{ value: 'no', label: t('Extra address') }, { value: 'yes', label: t('Make default') }]} />}
    {tried && Object.keys(problems).length > 0 && <Notice error message={t('Fill in the fields marked in red.')} />}
    <WriteOutcome write={save} onRefresh={onClose} />
    <WriteOutcome write={remove} onRefresh={onClose} />
    <Actions busy={busy} saveLabel={location ? t('Save address') : t('Add address')} onSave={() => void submit()} onCancel={onClose}
      extra={location ? <Button compact variant="danger" title={t('Delete')} icon="trash-outline" disabled={busy} onPress={() => { save.reset(); remove.reset(); setConfirmRemove(true); }} /> : null} />
    {location?.is_default && <AppText tone="caption">{t('To delete the default address, make another address the default first.')}</AppText>}
    {confirmRemove && location && <ConfirmDialog visible title={t('Delete this address?')} destructive busy={remove.pending} confirmLabel={t('Delete')}
      message={t('It is removed from their saved addresses. Orders that already used it keep their address.')} onConfirm={() => void doRemove()} onCancel={() => setConfirmRemove(false)}>
      <AppText style={{ fontWeight: '600' }}>{[location.name, location.address, location.city].filter(Boolean).join(', ')}</AppText>
      <WriteOutcome write={remove} onRefresh={() => setConfirmRemove(false)} />
    </ConfirmDialog>}
  </Card>;
}

// ---------------------------------------------------------------------------------------------
// Carrier document upload

type DocUpload = { file: PickedFile; type: UploadDocumentType; expiry: string };
export function CarrierDocumentUpload({ carrierId, onClose }: { carrierId: string; onClose(): void }) {
  const [type, setType] = useState<UploadDocumentType>('insurance_cert'); const [expiry, setExpiry] = useState('');
  const [file, setFile] = useState<PickedFile | null>(null); const [problem, setProblem] = useState<string | null>(null);
  const upload = useStaffWrite<DocUpload>({
    run: async (client, input) => {
      const form = new FormData(); form.append('document_type', input.type);
      if (input.expiry.trim()) form.append('expiry_date', input.expiry.trim());
      if (Platform.OS === 'web' && !input.file.file) form.append('file', await (await fetch(input.file.uri)).blob(), input.file.name); else appendFile(form, 'file', input.file);
      return client.upload(carrierDocumentsUploadPath(carrierId), form, t('A document is already uploading.'));
    },
    success: (_, input) => t('{0} uploaded.', [carrierDocumentLabel(input.type)]),
  });
  async function choose(camera: boolean | null) {
    setProblem(null); upload.reset();
    try {
      if (camera === null) { const picked = await pickFile(DOCUMENT_FILE_TYPES); if (picked) setFile(picked); return; }
      const uri = await capturePhoto(camera); if (uri) setFile({ uri, name: `${type}-${Date.now()}.jpg`, mimeType: 'image/jpeg', size: null });
    } catch (error) { setProblem(errorMessage(error)); }
  }
  async function submit() {
    upload.reset(); const issue = documentProblem(type, expiry, Boolean(file)); setProblem(issue);
    if (issue || !file) return;
    if (await upload.submit({ file, type, expiry }) !== undefined) { setFile(null); setExpiry(''); }
  }
  return <Card style={{ gap: 12 }} testID="document-upload">
    <AppText tone="subheading">{t('Upload a document')}</AppText>
    <FilterChips<UploadDocumentType> options={UPLOAD_DOCUMENT_TYPES.map(value => ({ value, label: carrierDocumentLabel(value) }))} value={type} onChange={setType} />
    <TextField label={documentNeedsExpiry(type) ? t('Expires on') : t('Expires on (optional)')} value={expiry} onChangeText={setExpiry} placeholder="YYYY-MM-DD" maxLength={10}
      keyboardType="numbers-and-punctuation" autoCorrect={false} editable={!upload.pending}
      hint={documentNeedsExpiry(type) ? t('A new certificate replaces the one on file and updates the insurance date.') : undefined} />
    <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
      {Platform.OS !== 'web' && <Button compact secondary title={t('Take a photo')} icon="camera-outline" disabled={upload.pending} onPress={() => void choose(true)} />}
      <Button compact secondary title={t('Choose a photo')} icon="image-outline" disabled={upload.pending} onPress={() => void choose(false)} />
      <Button compact secondary title={t('Choose a file')} icon="document-outline" disabled={upload.pending} onPress={() => void choose(null)} />
    </View>
    {file && <AppText tone="caption">{[file.name, fileSize(file.size)].filter(Boolean).join(' · ')}</AppText>}
    {problem && <Notice error message={problem} />}
    <WriteOutcome write={upload} onRefresh={onClose} />
    <Actions busy={upload.pending} saveLabel={t('Upload')} onSave={() => void submit()} onCancel={onClose} />
  </Card>;
}
