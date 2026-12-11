import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  chatListPath, chatReplyPath, exceptionEntity, exceptionsCentrePath, isChatMediaPath, lastMessageId, notificationTarget, replyBody, replyProblem, sortExceptions,
  type CentreException,
} from '../src/api/staff-inbox';

const exc = (id: string, over: Partial<CentreException>): CentreException => ({
  id, order_id: 'O1', type: 'other', severity: 'medium', description: '', status: 'open', reported_by: 'admin', reported_at: '2026-12-10T10:00:00Z', created_at: '2026-12-10T10:00:00Z',
  resolved_at: null, resolution_note: null, customer_id: null, customer_name: null, carrier_id: null, ...over,
});

test('exceptions centre: the web\'s entity split and order; the phone skips the support lists', () => {
  assert.equal(exceptionsCentrePath('open'), '/api/admin/exceptions?filter=open&support=0');
  assert.equal(exceptionEntity(exc('a', { type: 'carrier_no_show' })), 'carrier');
  assert.equal(exceptionEntity(exc('a', { carrier_id: 'C1' })), 'carrier');
  assert.equal(exceptionEntity(exc('a', { type: 'route_paused' })), 'route');
  assert.equal(exceptionEntity(exc('a', { type: 'pickup_delayed' })), 'order');
  const sorted = sortExceptions([
    exc('resolved', { status: 'resolved', severity: 'critical' }), exc('low', { severity: 'low' }),
    exc('old-critical', { severity: 'critical', reported_at: '2026-12-01T00:00:00Z' }), exc('new-critical', { severity: 'critical', reported_at: '2026-12-11T00:00:00Z' }),
  ]);
  assert.deepEqual(sorted.map(e => e.id), ['new-critical', 'old-critical', 'low', 'resolved']);
});

test('notifications open the app screen for known links only', () => {
  assert.deepEqual(notificationTarget('/admin/orders/ORD-1'), { pathname: '/(workspace)/board/[id]', params: { id: 'ORD-1' } });
  assert.deepEqual(notificationTarget('/admin/quotes/INQ-9'), { pathname: '/(workspace)/staff-quotes/[id]', params: { id: 'INQ-9' } });
  assert.deepEqual(notificationTarget('/admin/customers/C-2'), { pathname: '/(workspace)/staff-customers/[id]', params: { id: 'C-2' } });
  assert.equal(notificationTarget('/admin/finance'), null);
  assert.equal(notificationTarget('https://example.invalid/admin/orders/1'), null);
  assert.equal(notificationTarget('/admin/orders/../users'), null);
});

test('texts: list path, reply guard and checks, only server media paths open', () => {
  assert.equal(chatListPath(2, 'unread', ' 416 '), '/api/admin/sms/conversations?page=2&limit=25&filter=unread&search=416');
  assert.equal(chatListPath(1, 'all', ''), '/api/admin/sms/conversations?page=1&limit=25&filter=all');
  assert.throws(() => chatReplyPath(0)); assert.throws(() => chatReplyPath(1.5));
  assert.deepEqual(replyBody(' hi ', 42), { text: 'hi', lastSeenMessageId: 42 }); assert.deepEqual(replyBody('hi', null), { text: 'hi' });
  assert.equal(lastMessageId([{ id: 3 }, { id: 9 }, { id: 5 }]), 9); assert.equal(lastMessageId([]), null);
  assert.ok(replyProblem('  ')); assert.ok(replyProblem('x'.repeat(1001))); assert.equal(replyProblem('ok'), null);
  assert.equal(isChatMediaPath('/api/admin/sms/media/abc-123.jpg'), true);
  assert.equal(isChatMediaPath('https://evil.invalid/x.jpg'), false); assert.equal(isChatMediaPath('/api/admin/sms/media/../x.jpg'), false); assert.equal(isChatMediaPath(null), false);
});
