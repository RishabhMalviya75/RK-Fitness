// Phase 3: schema validation and index definitions for all four models.
const test = require('node:test');
const assert = require('node:assert/strict');

const User = require('../models/User');
const Plan = require('../models/Plan');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const { buildCorsOptions } = require('../config/cors');
const { getDbState } = require('../config/db');

const uid = '507f1f77bcf86cd799439011';
const rawIndexes = (Model) => Model.schema.indexes();
const hasUnique = (Model, field) => rawIndexes(Model).some(([k, o]) => k[field] === 1 && o.unique === true);

test('User: rejects invalid email and phone', async () => {
  await assert.rejects(() => new User({ name: 'A', email: 'bad', phone: '+919876543210', passwordHash: 'x' }).validate());
  await assert.rejects(() => new User({ name: 'A', email: 'a@b.com', phone: '12', passwordHash: 'x' }).validate());
});

test('User: accepts valid doc and hides passwordHash by default', async () => {
  const doc = new User({ name: 'A', email: 'A@B.COM', phone: '+919876543210', passwordHash: 'x' });
  await doc.validate();
  assert.equal(doc.email, 'a@b.com');
  assert.equal(User.schema.path('passwordHash').options.select, false);
});

test('Plan: rejects invalid duration and negative price, defaults isActive', async () => {
  await assert.rejects(() => new Plan({ name: 'X', durationInMonths: 0, price: 999, description: 'd' }).validate());
  await assert.rejects(() => new Plan({ name: 'X', durationInMonths: 1, price: -5, description: 'd' }).validate());
  const plan = new Plan({ name: 'X', durationInMonths: 1, price: 1, description: 'd' });
  assert.equal(plan.isActive, true);
  assert.deepEqual(plan.benefits, []);
});

test('Membership: date rules for Pending vs Active', async () => {
  await assert.rejects(() => new Membership({ userId: uid, planId: uid, status: 'Active' }).validate());
  await assert.rejects(() => new Membership({
    userId: uid, planId: uid, status: 'Active',
    startDate: new Date('2026-01-10'), endDate: new Date('2026-01-01'),
  }).validate());
  await new Membership({ userId: uid, planId: uid }).validate();
  await new Membership({
    userId: uid, planId: uid, status: 'Active',
    startDate: new Date('2026-01-01'), endDate: new Date('2026-02-01'),
  }).validate();
});

test('Indexes: unique email, unique plan name, provider-aware partial unique payment indexes', () => {
  assert.ok(hasUnique(User, 'email'));
  assert.ok(hasUnique(Plan, 'name'));
  const order = rawIndexes(Payment).find(
    ([k, o]) => k.razorpayOrderId === 1 && o.unique === true
  );
  assert.ok(order, 'razorpayOrderId must have a unique index');
  assert.equal(order[1].name, 'razorpayOrderId_partial_unique');
  assert.equal(order[1].partialFilterExpression.razorpayOrderId.$type, 'string');
  const partial = rawIndexes(Payment).find(
    ([k, o]) => k.razorpayPaymentId === 1 && o.unique === true
  );
  assert.ok(partial, 'razorpayPaymentId must have a unique index');
  assert.equal(partial[1].partialFilterExpression.razorpayPaymentId.$type, 'string');
  assert.equal(Payment.schema.path('razorpayPaymentId').defaultValue, undefined, 'must default to undefined, not null');
  assert.equal(Payment.schema.path('demoOrderId').defaultValue, undefined, 'must default to undefined, not null');
  assert.equal(Payment.schema.path('demoPaymentId').defaultValue, undefined, 'must default to undefined, not null');
  for (const field of ['demoOrderId', 'demoPaymentId']) {
    const demo = rawIndexes(Payment).find(([k, o]) => k[field] === 1 && o.unique === true);
    assert.ok(demo, `${field} must have a partial unique index`);
    assert.equal(demo[1].partialFilterExpression[field].$type, 'string');
  }
  assert.ok(rawIndexes(Membership).some(([k]) => k.userId === 1 && k.status === 1 && k.endDate === -1));
});

test('CORS: allows configured origin, rejects unknown origin', () => {
  const opts = buildCorsOptions();
  let allowed = false;
  let blocked = false;
  opts.origin('http://localhost:5173', (err, ok) => { allowed = !err && ok; });
  opts.origin('http://evil.example', (err) => { blocked = !!err; });
  assert.equal(allowed, true);
  assert.equal(blocked, true);
});

test('getDbState reports disconnected before any connection', () => {
  assert.equal(getDbState(), 'disconnected');
});
