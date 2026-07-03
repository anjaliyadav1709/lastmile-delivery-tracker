const db = require('../db/db');
const { detectZoneByPincode } = require('./zoneDetection');

const VOLUMETRIC_DIVISOR = 5000; // standard industry divisor, L x B x H (cm) / 5000 = kg

/**
 * Computes volumetric weight in kg from dimensions in cm.
 */
function computeVolumetricWeight(lengthCm, breadthCm, heightCm) {
  const volumetric = (lengthCm * breadthCm * heightCm) / VOLUMETRIC_DIVISOR;
  return Math.round(volumetric * 100) / 100;
}

/**
 * Fetches the currently active rate card for a given order_type + relation
 * (relation is 'intra' if pickup zone === drop zone, else 'inter').
 */
function getActiveRateCard(orderType, relation) {
  return db
    .prepare(
      `SELECT * FROM rate_cards
       WHERE order_type = ? AND relation = ? AND is_active = 1
       ORDER BY effective_from DESC LIMIT 1`
    )
    .get(orderType, relation);
}

function getCodConfig(orderType) {
  return db.prepare('SELECT * FROM cod_surcharge_config WHERE order_type = ?').get(orderType);
}

/**
 * Full quote calculation used at order-creation time.
 * Throws a descriptive error if a pincode isn't zone-mapped or no rate card exists,
 * so the caller can surface a clear message to the user before they confirm.
 *
 * @returns {object} breakdown of the charge plus the resolved zones/rate card id
 */
function calculateOrderCharge({
  pickupPincode,
  dropPincode,
  lengthCm,
  breadthCm,
  heightCm,
  actualWeightKg,
  orderType, // 'B2B' | 'B2C'
  paymentType, // 'Prepaid' | 'COD'
  declaredValue = 0,
}) {
  const pickupZone = detectZoneByPincode(pickupPincode);
  const dropZone = detectZoneByPincode(dropPincode);

  if (!pickupZone) throw new Error(`Pickup pincode ${pickupPincode} is not mapped to any zone`);
  if (!dropZone) throw new Error(`Drop pincode ${dropPincode} is not mapped to any zone`);

  const relation = pickupZone.id === dropZone.id ? 'intra' : 'inter';

  const rateCard = getActiveRateCard(orderType, relation);
  if (!rateCard) {
    throw new Error(`No active rate card configured for ${orderType} / ${relation}`);
  }

  const volumetricWeightKg = computeVolumetricWeight(lengthCm, breadthCm, heightCm);
  const rawChargeableWeight = Math.max(actualWeightKg, volumetricWeightKg);
  const chargeableWeightKg = Math.max(rawChargeableWeight, rateCard.min_chargeable_kg);

  const baseCharge = rateCard.base_price;
  const weightCharge = round2(chargeableWeightKg * rateCard.price_per_kg);

  let codSurcharge = 0;
  if (paymentType === 'COD') {
    const codConfig = getCodConfig(orderType);
    if (codConfig) {
      const computed = codConfig.flat_fee + (declaredValue * codConfig.percent_of_value) / 100;
      codSurcharge = round2(Math.max(computed, codConfig.min_fee));
    }
  }

  const totalCharge = round2(baseCharge + weightCharge + codSurcharge);

  return {
    pickupZone,
    dropZone,
    relation,
    rateCard,
    volumetricWeightKg,
    chargeableWeightKg,
    baseCharge: round2(baseCharge),
    weightCharge,
    codSurcharge,
    totalCharge,
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

module.exports = {
  computeVolumetricWeight,
  getActiveRateCard,
  getCodConfig,
  calculateOrderCharge,
  VOLUMETRIC_DIVISOR,
};
