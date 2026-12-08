// Saved pickup/delivery addresses of a dealership (the web portal's address book, /api/portal/locations).
// Rules follow the server's parsePortalLocationInput: name, street, city, province and postal code are
// required; the contact is optional, and a contact phone must be a 10-digit number when given.
import { PROVINCES, isCanadianPhone, normalizePostalCode, phoneDigits, type SavedLocation } from './booking';

import { t } from '../../i18n';
export type AddressForm = {
  name: string; address: string; city: string; province: string; postalCode: string; contactName: string; contactPhone: string; isDefault: boolean;
};
export const emptyAddress = (): AddressForm => ({ name: '', address: '', city: '', province: 'ON', postalCode: '', contactName: '', contactPhone: '', isDefault: false });
export const addressFromLocation = (location: SavedLocation): AddressForm => ({
  name: location.name, address: location.address, city: location.city, province: location.province || 'ON', postalCode: location.postal_code,
  contactName: location.contact_name ?? '', contactPhone: phoneDigits(location.contact_phone ?? ''), isDefault: location.is_default,
});

export type AddressErrors = Partial<Record<'name' | 'address' | 'city' | 'province' | 'postalCode' | 'contactPhone', string>>;
export function addressErrors(form: AddressForm): AddressErrors {
  const errors: AddressErrors = {};
  if (!form.name.trim()) errors.name = t('Give this address a name, for example "Main lot".');
  if (!form.address.trim()) errors.address = t('Street address is required.');
  if (!form.city.trim()) errors.city = t('City is required.');
  if (!(PROVINCES as readonly string[]).includes(form.province)) errors.province = t('Choose a province.');
  if (!form.postalCode.trim()) errors.postalCode = t('Postal code is required.');
  if (phoneDigits(form.contactPhone) && !isCanadianPhone(form.contactPhone)) errors.contactPhone = t('Enter a 10-digit phone number, or leave it empty.');
  return errors;
}

/** Body for POST /api/portal/locations and PATCH /api/portal/locations/[id] (same field names as the web). */
export function addressPayload(form: AddressForm, organizationId: string) {
  return {
    organization_id: organizationId,
    name: form.name.trim().slice(0, 150), address: form.address.trim().slice(0, 300), city: form.city.trim().slice(0, 100),
    province: form.province, postal_code: normalizePostalCode(form.postalCode),
    contact_name: form.contactName.trim().slice(0, 150) || null, contact_phone: phoneDigits(form.contactPhone) || null,
    is_default: form.isDefault,
  };
}

export const addressLine = (location: Pick<SavedLocation, 'address' | 'city' | 'province' | 'postal_code'>) =>
  `${location.address}, ${location.city}, ${location.province} · ${location.postal_code}`;
