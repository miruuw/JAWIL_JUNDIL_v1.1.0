
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, default: '' },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['customer', 'owner', 'driver'], default: 'customer' },
  active: { type: Boolean, default: true }
}, { timestamps: true });

const vehicleSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  category: { type: String, enum: ['Mobil', 'Minibus Short', 'Minibus Long', 'Bus'], required: true },
  plateNumber: { type: String, required: true, unique: true, trim: true },
  capacity: { type: Number, required: true, min: 1 },
  description: { type: String, default: '' },
  imageUrl: { type: String, default: '' },
  rentalEnabled: { type: Boolean, default: true },
  travelEnabled: { type: Boolean, default: true },
  rentalWithDriverPricePerDay: { type: Number, default: 0, min: 0 },
  rentalWithoutDriverPricePerDay: { type: Number, default: 0, min: 0 },
  // Legacy field retained so existing vehicle records remain readable.
  pricePerDay: { type: Number, default: 0, min: 0 },
  pricePerSeat: { type: Number, default: 0, min: 0 },
  distanceRatePerKm: { type: Number, default: 0, min: 0 },
  minimumTripFare: { type: Number, default: 0, min: 0 },
  active: { type: Boolean, default: true }
}, { timestamps: true });

const bookingSchema = new mongoose.Schema({
  code: { type: String, unique: true },

  customer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },

  vehicle: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vehicle',
    required: true
  },

  driver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },

  serviceType: {
    type: String,
    enum: ['rental', 'travel'],
    required: true
  },
  rentalDriverOption: { type: String, enum: ['with_driver', 'without_driver', ''], default: '' },
  rentalPricePerDaySnapshot: { type: Number, default: 0, min: 0 },

  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  pickup: { type: String, required: true },
  destination: { type: String, required: true },
  pickupLat: { type: Number, default: 0 },
  pickupLon: { type: Number, default: 0 },
  destinationLat: { type: Number, default: 0 },
  destinationLon: { type: Number, default: 0 },
  routeDistanceKm: { type: Number, default: 0, min: 0 },
  routeDurationText: { type: String, default: '' },
  distanceRatePerKm: { type: Number, default: 0, min: 0 },
  tripDirection: { type: String, enum: ['one_way', 'round_trip', 'pending'], default: 'pending' },
  oneWayEstimate: { type: Number, default: 0, min: 0 },
  roundTripEstimate: { type: Number, default: 0, min: 0 },
  finalPriceConfirmed: { type: Boolean, default: false },
  contactPhone: { type: String, default: '' },
  passengerCount: { type: Number, required: true, min: 1 },
  seats: { type: Number, default: 0 },
  customerNote: { type: String, default: '' },

  totalPrice: {
    type: Number,
    default: 0,
    min: 0
  },

  status: {
    type: String,
    enum: ['pending', 'confirmed', 'rejected', 'completed', 'cancelled'],
    default: 'pending'
  },

  /* PAYMENT CONFIGURATION */

  paymentMethod: {
    type: String,
    enum: ['whatsapp', 'manual'],
    default: 'whatsapp'
  },

  paymentPlan: {
    type: String,
    enum: ['dp', 'full', 'on_trip'],
    default: 'on_trip'
  },

  paymentTiming: {
    type: String,
    enum: ['departure', 'return'],
    default: 'departure'
  },

  paymentStatus: {
    type: String,
    enum: [
      'unpaid',
      'pending',
      'dp_paid',
      'partially_paid',
      'paid',
      'failed',
      'refunded'
    ],
    default: 'unpaid'
  },

  // Nominal DP yang direncanakan pelanggan
  dpAmount: {
    type: Number,
    default: 0,
    min: 0
  },

  // Nominal yang benar-benar sudah diterima owner
  amountPaid: {
    type: Number,
    default: 0,
    min: 0
  },

  // Sisa tagihan berdasarkan pembayaran aktual
  remainingAmount: {
    type: Number,
    default: 0,
    min: 0
  },

  // Dipertahankan untuk kompatibilitas data lama
  dpPercent: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },

  paymentNote: { type: String, default: '' },
  paidAt: { type: Date, default: null },
  dpPaidAt: { type: Date, default: null },

  midtransOrderId: { type: String, default: '', index: true },
  midtransTransactionId: { type: String, default: '' },
  midtransPaymentType: { type: String, default: '' },
  midtransTransactionStatus: { type: String, default: '' },
  midtransSnapToken: { type: String, default: '' },
  midtransRedirectUrl: { type: String, default: '' },

  ownerNote: { type: String, default: '' }

}, { timestamps: true });

bookingSchema.index({
  vehicle: 1,
  startDate: 1,
  endDate: 1,
  status: 1
});

bookingSchema.index({
  driver: 1,
  startDate: 1,
  endDate: 1,
  status: 1
});

export const User = mongoose.model('User', userSchema);
export const Vehicle = mongoose.model('Vehicle', vehicleSchema);
export const Booking = mongoose.model('Booking', bookingSchema);
