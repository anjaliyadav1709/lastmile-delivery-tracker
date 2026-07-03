const nodemailer = require('nodemailer');
const { v4: uuid } = require('uuid');
const db = require('../db/db');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 587,
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  return transporter;
}

/**
 * Sends (or logs) an email notification and always records it in the
 * notifications table for audit purposes, regardless of delivery success.
 */
async function notify({ orderId, userId, toEmail, subject, body }) {
  const id = uuid();
  let status = 'logged';

  const t = getTransporter();
  if (t && toEmail) {
    try {
      await t.sendMail({
        from: process.env.SMTP_FROM || 'no-reply@lastmile.test',
        to: toEmail,
        subject,
        text: body,
      });
      status = 'sent';
    } catch (err) {
      status = 'failed';
      console.error('[notify] email send failed:', err.message);
    }
  } else {
    // No SMTP configured (or fallback enabled) - just log it
    console.log(`[notify:console] To: ${toEmail} | Subject: ${subject}\n${body}`);
  }

  db.prepare(
    `INSERT INTO notifications (id, order_id, user_id, channel, subject, body, status)
     VALUES (?,?,?,?,?,?,?)`
  ).run(id, orderId || null, userId || null, 'email', subject, body, status);

  return { id, status };
}

/**
 * Convenience helper: notify the customer about a status change on their order.
 */
async function notifyOrderStatusChange(order, customer, statusNote = '') {
  const subject = `Order ${order.order_number}: status updated to "${order.status}"`;
  const body =
    `Hi ${customer.name},\n\n` +
    `Your order ${order.order_number} is now: ${order.status}.\n` +
    (statusNote ? `Note: ${statusNote}\n\n` : '\n') +
    `Track your order any time by logging into your account.\n\n` +
    `- Last-Mile Delivery Tracker`;

  return notify({
    orderId: order.id,
    userId: customer.id,
    toEmail: customer.email,
    subject,
    body,
  });
}

module.exports = { notify, notifyOrderStatusChange };
