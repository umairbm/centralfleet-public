// Heavy SYNTHETIC dataset for speed testing (about 10x the real volume in December 2026), written only
// into a local database central_fleet_heavy_<hex> by local-backend.mjs heavy-init. No real record:
// companies, people, addresses and VINs are generated; emails use example.invalid.
// Same numbers every run (seeded random), so timings can be compared between runs.

export const HEAVY = {
  carriers: 1000, organizations: 2000, orders: 20000, heavyCustomerOrders: 5000, heavyCarrierLoads: 3000,
  quotes: 20000, heavyCustomerQuotes: 3000, routes: 50000, eventsPerOrder: 3,
};
export const HEAVY_ACCOUNTS = {
  carrier: 'heavy.carrier@example.invalid', customer: 'heavy.customer@example.invalid', admin: 'heavy.admin@example.invalid',
};

let seed = 20261204;
const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = list => list[Math.floor(random() * list.length)];
const weighted = pairs => { let r = random() * pairs.reduce((sum, [, w]) => sum + w, 0); for (const [value, w] of pairs) { if ((r -= w) <= 0) return value; } return pairs[0][0]; };
const pad = (n, size) => String(n).padStart(size, '0');
const dayOffset = days => { const d = new Date(); d.setUTCHours(12, 0, 0, 0); d.setUTCDate(d.getUTCDate() + days); return d; };

// Public city centres (no street addresses).
const CITIES = [
  ['Toronto', 'ON', 43.6532, -79.3832], ['Ottawa', 'ON', 45.4215, -75.6972], ['Hamilton', 'ON', 43.2557, -79.8711], ['London', 'ON', 42.9849, -81.2453],
  ['Kingston', 'ON', 44.2312, -76.486], ['Windsor', 'ON', 42.3149, -83.0364], ['Barrie', 'ON', 44.3894, -79.6903], ['Sudbury', 'ON', 46.4917, -80.993],
  ['Kitchener', 'ON', 43.4516, -80.4925], ['Oshawa', 'ON', 43.8971, -78.8658], ['Montréal', 'QC', 45.5019, -73.5674], ['Québec City', 'QC', 46.8139, -71.208],
  ['Laval', 'QC', 45.6066, -73.7124], ['Gatineau', 'QC', 45.4765, -75.7013], ['Sherbrooke', 'QC', 45.4042, -71.8929], ['Trois-Rivières', 'QC', 46.3432, -72.5477],
  ['Halifax', 'NS', 44.6488, -63.5752], ['Moncton', 'NB', 46.0878, -64.7782], ['Winnipeg', 'MB', 49.8951, -97.1384], ['Calgary', 'AB', 51.0447, -114.0719],
  ['Edmonton', 'AB', 53.5461, -113.4938], ['Vancouver', 'BC', 49.2827, -123.1207], ['Regina', 'SK', 50.4452, -104.6189], ['Saskatoon', 'SK', 52.1332, -106.67],
];
const MAKES = [['Toyota', ['Corolla', 'Camry', 'RAV4', 'Highlander']], ['Honda', ['Civic', 'Accord', 'CR-V', 'Pilot']], ['Ford', ['F-150', 'Escape', 'Explorer']],
  ['Hyundai', ['Elantra', 'Tucson', 'Santa Fe']], ['Kia', ['Forte', 'Sportage', 'Sorento']], ['Mazda', ['Mazda3', 'CX-5', 'CX-30']], ['Chevrolet', ['Malibu', 'Equinox', 'Silverado']]];
const TYPES = ['sedan', 'suv', 'pickup', 'van'];
const vin = n => 'HV' + pad(n, 15); // 17 characters, clearly synthetic

async function batched(label, total, make, write, size = 5000) {
  const t = Date.now();
  for (let start = 0; start < total; start += size) {
    const rows = []; for (let i = start; i < Math.min(total, start + size); i++) rows.push(make(i));
    await write(rows);
  }
  console.log(`  ${label}: ${total.toLocaleString('en-CA')} rows (${((Date.now() - t) / 1000).toFixed(1)} s)`);
}

export async function seedHeavy(db, passwordHash) {
  const carrierId = i => 'HV-C' + pad(i + 1, 4); const orgId = i => 'HV-O' + pad(i + 1, 4);
  await batched('carriers', HEAVY.carriers, i => ({
    id: carrierId(i), companyName: `Heavy Test Carrier ${pad(i + 1, 4)}`, contactName: 'Synthetic contact', contactEmail: `carrier${i + 1}@example.invalid`,
    status: i === 0 ? 'active' : weighted([['active', 70], ['pending', 20], ['inactive', 10]]), portalEnabled: true,
  }), rows => db.carrier.createMany({ data: rows }));
  await batched('organizations', HEAVY.organizations, i => ({
    id: orgId(i), companyName: `Heavy Test Dealer ${pad(i + 1, 4)}`, customerType: 'dealership', contactName: 'Synthetic contact',
    contactEmail: `dealer${i + 1}@example.invalid`, paymentTerms: 'net_30',
  }), rows => db.organization.createMany({ data: rows }));

  const statuses = [['delivered', 60], ['in_transit', 8], ['dispatched', 8], ['needs_carrier', 8], ['confirmed', 4], ['carrier_pending_acceptance', 4], ['cancelled', 6], ['on_hold', 2]];
  const orders = []; let heavyLoads = 0;
  await batched('orders', HEAVY.orders, i => {
    const status = weighted(statuses);
    const org = i < HEAVY.heavyCustomerOrders ? orgId(0) : orgId(1 + Math.floor(random() * (HEAVY.organizations - 1)));
    const hasCarrier = !['needs_carrier', 'confirmed'].includes(status) && !(status === 'cancelled' && random() < 0.5);
    const heavyCarrier = hasCarrier && heavyLoads < HEAVY.heavyCarrierLoads && random() < 0.2;
    if (heavyCarrier) heavyLoads++;
    const carrier = !hasCarrier ? null : heavyCarrier ? carrierId(0) : carrierId(1 + Math.floor(random() * (HEAVY.carriers - 1)));
    const [pc, pp] = pick(CITIES); let d = pick(CITIES); while (d[0] === pc) d = pick(CITIES);
    const [make, models] = pick(MAKES); const age = status === 'delivered' ? -Math.floor(random() * 700) - 3 : -Math.floor(random() * 10) + (['needs_carrier', 'confirmed', 'dispatched', 'carrier_pending_acceptance'].includes(status) ? 8 : 0);
    const price = 300 + Math.floor(random() * 900);
    const row = {
      id: 'HV-' + pad(i + 1, 6), organizationId: org, carrierId: carrier, vehicleType: pick(TYPES), vin: vin(i + 1), year: String(2015 + Math.floor(random() * 11)), make, model: pick(models),
      condition: 'running', transportType: 'open', pickupAddress: 'Synthetic pickup lot', pickupCity: pc, pickupProvince: pp,
      deliveryAddress: 'Synthetic delivery lot', deliveryCity: d[0], deliveryProvince: d[1], customerPrice: price, carrierCost: Math.round(price * 0.78), status,
      carrierAckStatus: status === 'dispatched' ? (random() < 0.4 ? 'pending' : 'acknowledged') : null,
      estimatedPickupDate: dayOffset(age), estimatedDeliveryDate: dayOffset(age + 2),
      actualPickupDate: ['in_transit', 'delivered'].includes(status) ? dayOffset(age) : null, actualDeliveryDate: status === 'delivered' ? dayOffset(age + 2) : null,
      createdAt: dayOffset(age - 5),
    };
    orders.push({ id: row.id, organizationId: org, carrierId: carrier, status, price, age });
    return row;
  }, rows => db.order.createMany({ data: rows }));

  const delivered = orders.filter(o => o.status === 'delivered');
  await batched('invoices', delivered.length, i => {
    const o = delivered[i]; const total = Math.round(o.price * 1.13 * 100) / 100;
    const status = o.age > -30 ? 'sent' : weighted([['paid', 90], ['overdue', 10]]);
    return { id: 'HV-INV-' + pad(i + 1, 6), orderId: o.id, organizationId: o.organizationId, amount: o.price, subtotalBeforeTax: o.price, hstRate: 13, totalDue: total, status,
      issuedAt: dayOffset(o.age + 2), dueDate: dayOffset(o.age + 32), paidAt: status === 'paid' ? dayOffset(o.age + 20) : null,
      amountPaid: status === 'paid' ? total : 0, balanceDue: status === 'paid' ? 0 : total };
  }, rows => db.invoice.createMany({ data: rows }));
  const paidOut = delivered.filter(o => o.carrierId);
  await batched('carrier payments', paidOut.length, i => {
    const o = paidOut[i];
    return { orderId: o.id, carrierId: o.carrierId, amount: Math.round(o.price * 0.78), status: o.age > -20 ? 'pending' : 'paid', dueDate: dayOffset(o.age + 30), paidDate: o.age > -20 ? null : dayOffset(o.age + 25) };
  }, rows => db.carrierPayment.createMany({ data: rows }));
  await batched('activity events', orders.length * HEAVY.eventsPerOrder, i => {
    const o = orders[Math.floor(i / HEAVY.eventsPerOrder)]; const step = i % HEAVY.eventsPerOrder;
    const [eventType, description] = [['created', 'Order created (synthetic)'], ['carrier_assigned', 'Carrier assigned (synthetic)'], ['status_changed', 'Status changed (synthetic)']][step];
    return { id: `HV-EV-${pad(i + 1, 7)}`, parentType: 'order', parentId: o.id, eventType, actorType: 'system', actorName: 'Synthetic', description, createdAt: dayOffset(o.age - 5 + step) };
  }, rows => db.activityEvent.createMany({ data: rows }));
  const talk = orders.filter(o => o.organizationId === orgId(0) && !['delivered', 'cancelled'].includes(o.status));
  await batched('order messages', talk.length * 2, i => {
    const o = talk[Math.floor(i / 2)]; const fromCustomer = i % 2 === 0;
    return { id: `HV-MSG-${pad(i + 1, 6)}`, orderId: o.id, organizationId: o.organizationId, authorType: fromCustomer ? 'customer' : 'admin',
      authorName: fromCustomer ? 'Synthetic customer' : 'Synthetic dispatch', content: fromCustomer ? 'Synthetic question about this order.' : 'Synthetic answer.', createdAt: dayOffset(o.age - 1) };
  }, rows => db.orderMessage.createMany({ data: rows }));

  const quoteStatuses = [['accepted', 40], ['expired', 20], ['declined', 10], ['sent_to_customer', 10], ['sourcing_rates', 8], ['new_request', 7], ['cancelled', 5]];
  const quotes = [];
  await batched('quotes', HEAVY.quotes, i => {
    const status = weighted(quoteStatuses); const org = i < HEAVY.heavyCustomerQuotes ? orgId(0) : orgId(1 + Math.floor(random() * (HEAVY.organizations - 1)));
    const [pc, pp] = pick(CITIES); let d = pick(CITIES); while (d[0] === pc) d = pick(CITIES);
    const priced = !['sourcing_rates', 'new_request'].includes(status); const unit = 300 + Math.floor(random() * 900);
    const age = status === 'sent_to_customer' ? -Math.floor(random() * 3) : -Math.floor(random() * 600) - 5;
    quotes.push(i);
    return { id: 'HV-Q-' + pad(i + 1, 6), organizationId: org, status, pickupAddress: `Synthetic lot, ${pc}, ${pp}`, deliveryAddress: `Synthetic lot, ${d[0]}, ${d[1]}`,
      pickupDateRequested: dayOffset(age + 5), deliveryDateRequested: dayOffset(age + 8), customerPricePerUnit: priced ? unit : null, customerPriceTotal: priced ? unit : null,
      validUntil: dayOffset(age + 7), transitDaysEstimate: 3, createdAt: dayOffset(age) };
  }, rows => db.quote.createMany({ data: rows }));
  await batched('quote vehicles', quotes.length, i => {
    const [make, models] = pick(MAKES);
    return { quoteId: 'HV-Q-' + pad(i + 1, 6), year: '2022', make, model: pick(models), vehicleType: pick(TYPES), condition: 'running', transportType: 'open' };
  }, rows => db.quoteVehicle.createMany({ data: rows }));

  await batched('routes', HEAVY.routes, i => {
    const o = CITIES[i % CITIES.length]; const d = CITIES[(i * 7 + 3) % CITIES.length] === o ? CITIES[(i + 1) % CITIES.length] : CITIES[(i * 7 + 3) % CITIES.length];
    return { id: 'HV-R-' + pad(i + 1, 6), name: `${o[0]} to ${d[0]} #${i + 1}`, originCity: o[0], originProvince: o[1], originLat: o[2], originLng: o[3], originRadiusKm: 50,
      destinationCity: d[0], destinationProvince: d[1], destinationLat: d[2], destinationLng: d[3], destinationRadiusKm: 50, status: i % 10 === 0 ? 'paused' : 'active' };
  }, rows => db.route.createMany({ data: rows }));
  await batched('route carrier options', HEAVY.routes, i => ({ id: 'HV-RO-' + pad(i + 1, 6), routeId: 'HV-R-' + pad(i + 1, 6), carrierId: carrierId(i % HEAVY.carriers), rank: 1 }),
    rows => db.routeCarrierOption.createMany({ data: rows }));
  await batched('route prices', HEAVY.routes * 2, i => {
    const rate = 350 + (i % 600);
    return { routeCarrierOptionId: 'HV-RO-' + pad(Math.floor(i / 2) + 1, 6), vehicleType: i % 2 ? 'suv' : 'sedan', carrierRate: rate, customerRate: Math.round(rate * 1.28) };
  }, rows => db.routeCarrierPricing.createMany({ data: rows }));

  // The three test logins (password from README) on the heaviest customer and carrier, and one admin.
  const unlock = { passwordHash, failedAttempts: 0, lockedUntil: null, isActive: true };
  const carrierContact = await db.contact.create({ data: { ...unlock, name: 'Heavy test carrier', email: HEAVY_ACCOUNTS.carrier, type: 'carrier', portalAccess: true } });
  await db.carrierMembership.create({ data: { contactId: carrierContact.id, carrierId: carrierId(0), isPrimary: true, role: 'owner' } });
  const customerContact = await db.contact.create({ data: { ...unlock, name: 'Heavy test customer', email: HEAVY_ACCOUNTS.customer, type: 'customer', portalAccess: true } });
  await db.orgMembership.create({ data: { contactId: customerContact.id, organizationId: orgId(0), role: 'owner', isPrimary: true } });
  await db.user.create({ data: { ...unlock, name: 'Heavy test admin', email: HEAVY_ACCOUNTS.admin, role: 'admin' } });
  console.log('  logins: ' + Object.values(HEAVY_ACCOUNTS).join(', '));
}
