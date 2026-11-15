import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * MODULE 3, reqs 91 and 93: the PayPal SANDBOX (a third-party gateway in test mode, no real money).
 * The student pays on PayPal's own page, so this app never sees card numbers, CVVs or PayPal passwords.
 * Uses PayPal's REST API with Node's built-in fetch (no extra package):
 *   createOrder()  -> PayPal checkout link the student is sent to
 *   captureOrder() -> takes the payment after the student approved it on PayPal
 */

export const paypalConfigured = () => Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET);

/** PayPal has no EGP, so the sandbox charge is in USD at the demo rate from .env (EGP_PER_USD). */
export const toGatewayAmount = (egp) => ({ currency: 'USD', value: (egp / env.EGP_PER_USD).toFixed(2) });

/** PayPal's own explanation, e.g. "INSTRUMENT_DECLINED: The instrument presented was either declined…" */
function paypalError(body, fallback) {
  const detail = body?.details?.[0];
  return detail ? `${detail.issue}: ${detail.description ?? ''}`.trim() : (body?.message ?? fallback);
}

async function call(path, { method = 'POST', body, token } = {}) {
  let res;
  try {
    res = await fetch(`${env.PAYPAL_API_BASE}${path}`, {
      method,
      headers: token
        ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
        : {
            Authorization: `Basic ${Buffer.from(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
      body: token ? (body && JSON.stringify(body)) : body,
    });
  } catch {
    throw new ApiError(502, 'Could not reach the PayPal sandbox. Check the internet connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function accessToken() {
  if (!paypalConfigured()) {
    throw new ApiError(503, 'Card payments are not set up yet (PayPal sandbox keys are missing from the server .env).');
  }
  const { ok, data } = await call('/v1/oauth2/token', { body: 'grant_type=client_credentials' });
  if (!ok) throw new ApiError(502, 'PayPal sandbox refused the app keys. Check PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET.');
  return data.access_token;
}

/** Creates a PayPal checkout order. Returns its id and the PayPal page the student must open. */
export async function createOrder({ amount, reference, description, returnUrl, cancelUrl }) {
  const token = await accessToken();
  const { ok, data } = await call('/v2/checkout/orders', {
    token,
    body: {
      intent: 'CAPTURE',
      purchase_units: [{ reference_id: reference, description, amount: { currency_code: amount.currency, value: amount.value } }],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: 'GUC Scheduling',
            user_action: 'PAY_NOW',
            shipping_preference: 'NO_SHIPPING',
            return_url: returnUrl,
            cancel_url: cancelUrl,
          },
        },
      },
    },
  });
  if (!ok) throw new ApiError(502, `PayPal could not start the payment. ${paypalError(data, '')}`.trim());
  const approveUrl = data.links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href;
  if (!approveUrl) throw new ApiError(502, 'PayPal did not return a payment page.');
  return { orderId: data.id, approveUrl };
}

/**
 * Takes the payment of an order the student approved on PayPal.
 * Returns { paid: true, captureId } or { paid: false, reason } (declined, not approved, …).
 */
export async function captureOrder(orderId) {
  const token = await accessToken();
  const { ok, data } = await call(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, { token });
  const capture = data.purchase_units?.[0]?.payments?.captures?.[0];
  if (ok && data.status === 'COMPLETED' && capture?.status === 'COMPLETED') return { paid: true, captureId: capture.id };
  return { paid: false, reason: paypalError(data, `PayPal did not complete the payment (${capture?.status ?? data.status ?? 'unknown'}).`) };
}
