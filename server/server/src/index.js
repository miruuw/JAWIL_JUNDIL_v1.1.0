
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { User, Vehicle, Booking } from './models.js';
import { auth, allow } from './middleware.js';

const app = express();

// Domain yang diizinkan mengakses API.
// CLIENT_URL boleh berisi beberapa origin, dipisahkan koma.
const allowedOrigins = [
  'https://jawilnjondil.vercel.app',
  'http://localhost:5173',
  ...(process.env.CLIENT_URL || '')
    .split(',')
    .map(origin => origin.trim().replace(/\/$/, ''))
    .filter(Boolean)
];

// Izinkan deployment preview milik project JAWIL JUNDIL saja.
// Contoh: https://jawilnjondil-kh7mxgdp1-miruuws-projects.vercel.app
const isJawilVercelPreview = origin =>
  /^https:\/\/jawilnjondil-[a-z0-9-]+-miruuws-projects\.vercel\.app$/i.test(origin || '');

const corsOptions = {
  origin: (origin, callback) => {
    if (
      !origin ||
      allowedOrigins.includes(origin.replace(/\/$/, '')) ||
      isJawilVercelPreview(origin)
    ) {
      return callback(null, true);
    }

    console.warn(`CORS menolak origin: ${origin}`);
    return callback(new Error('Origin tidak diizinkan oleh CORS'));
  },
  credentials: false,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  optionsSuccessStatus: 204
};

// Pasang sebelum middleware lain dan seluruh route API.
app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));

const r2Ready = Boolean(
  process.env.R2_ACCOUNT_ID &&
  process.env.R2_ACCESS_KEY_ID &&
  process.env.R2_SECRET_ACCESS_KEY &&
  process.env.R2_BUCKET &&
  process.env.R2_PUBLIC_URL
);

const r2 = r2Ready
  ? new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
      }
    })
  : null;

app.use(helmet());
app.use(express.json({ limit: '1mb' }));

app.use('/api/auth', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40
}));

const port = process.env.PORT || 5000;

const safeUser = u => ({
  id: u._id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  role: u.role
});

const tokenFor = u => jwt.sign(
  { sub: u._id.toString(), role: u.role },
  process.env.JWT_SECRET,
  { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
);

const asyncRoute = fn => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const dateOnly = d => new Date(`${d}T00:00:00.000Z`);
const dayAfter = d => new Date(dateOnly(d).getTime() + 86400000);

const overlap = (aStart, aEnd, bStart, bEnd) =>
  new Date(aStart) < new Date(bEnd) &&
  new Date(aEnd) > new Date(bStart);

const activeStatuses = ['pending', 'confirmed'];

async function conflictCheck({
  vehicle,
  driver,
  startDate,
  endDate,
  excludeId = null
}) {
  const query = {
    status: { $in: activeStatuses },
    startDate: { $lt: dayAfter(endDate) },
    endDate: { $gte: dateOnly(startDate) }
  };

  if (excludeId) query._id = { $ne: excludeId };

  if (vehicle && await Booking.exists({ ...query, vehicle })) {
    return 'Kendaraan sudah memiliki pesanan pada rentang tanggal tersebut.';
  }

  if (driver && await Booking.exists({ ...query, driver })) {
    return 'Sopir sudah memiliki penugasan pada rentang tanggal tersebut.';
  }

  return null;
}

async function seedOwner() {
  const email = process.env.OWNER_EMAIL?.toLowerCase();
  const password = process.env.OWNER_PASSWORD;

  if (email && password && !await User.exists({ email })) {
    const passwordHash = await bcrypt.hash(password, 12);

    await User.create({
      name: process.env.OWNER_NAME || 'Owner',
      email,
      passwordHash,
      role: 'owner'
    });

    console.log(`Owner awal dibuat: ${email}`);
  }
}

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'Jawil Jundil API'
  });
});

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const { name, email, password, phone = '' } = req.body;

  if (!name || !email || !password || password.length < 8) {
    return res.status(400).json({
      message: 'Nama, email, dan password minimal 8 karakter wajib diisi.'
    });
  }

  const normalized = email.toLowerCase().trim();

  if (await User.exists({ email: normalized })) {
    return res.status(409).json({ message: 'Email sudah terdaftar.' });
  }

  const user = await User.create({
    name,
    email: normalized,
    phone,
    passwordHash: await bcrypt.hash(password, 12),
    role: 'customer'
  });

  res.status(201).json({
    token: tokenFor(user),
    user: safeUser(user)
  });
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const user = await User.findOne({
    email: String(req.body.email || '').toLowerCase().trim()
  });

  if (!user || !await bcrypt.compare(req.body.password || '', user.passwordHash)) {
    return res.status(401).json({ message: 'Email atau password salah.' });
  }

  if (!user.active) {
    return res.status(403).json({ message: 'Akun dinonaktifkan.' });
  }

  res.json({
    token: tokenFor(user),
    user: safeUser(user)
  });
}));

app.get('/api/auth/me', auth, (req, res) => {
  res.json({ user: safeUser(req.user) });
});

app.get('/api/vehicles', asyncRoute(async (req, res) => {
  const filter = { active: true };

  if (req.query.category) filter.category = req.query.category;

  res.json(await Vehicle.find(filter).sort({ category: 1, name: 1 }));
}));

app.get('/api/calendar', asyncRoute(async (req, res) => {
  const { from, to } = req.query;

  if (!from || !to || new Date(from) > new Date(to)) {
    return res.status(400).json({ message: 'Rentang tanggal tidak valid.' });
  }

  const bookings = await Booking.find({
    status: { $in: activeStatuses },
    startDate: { $lt: dayAfter(to) },
    endDate: { $gte: dateOnly(from) }
  })
    .populate('vehicle', 'name category plateNumber')
    .select('vehicle startDate endDate serviceType status');

  res.json(bookings.map(b => ({
    vehicle: b.vehicle,
    startDate: b.startDate,
    endDate: b.endDate,
    serviceType: b.serviceType,
    status: b.status
  })));
}));

app.post('/api/bookings', auth, allow('customer'), asyncRoute(async (req, res) => {
  const {
    vehicleId,
    serviceType,
    startDate,
    endDate,
    pickup,
    destination,
    contactPhone = '',
    passengerCount,
    seats = 0,
    customerNote = ''
  } = req.body;

  const vehicle = await Vehicle.findOne({ _id: vehicleId, active: true });

  if (!vehicle) {
    return res.status(404).json({
      message: 'Armada tidak ditemukan atau sedang nonaktif.'
    });
  }

  if (
    !['rental', 'travel'].includes(serviceType) ||
    !startDate ||
    !endDate ||
    !pickup?.trim() ||
    !destination?.trim()
  ) {
    return res.status(400).json({ message: 'Data pemesanan belum lengkap.' });
  }

  if (
    dateOnly(startDate) > dateOnly(endDate) ||
    dateOnly(startDate) < dateOnly(new Date().toISOString().slice(0, 10))
  ) {
    return res.status(400).json({ message: 'Tanggal perjalanan tidak valid.' });
  }

  const count = Number(passengerCount);
  const seatCount = Number(seats);

  if (!Number.isInteger(count) || count < 1 || count > vehicle.capacity) {
    return res.status(400).json({
      message: `Jumlah penumpang harus 1 sampai ${vehicle.capacity}.`
    });
  }

  if (
    serviceType === 'travel' &&
    (!Number.isInteger(seatCount) || seatCount < 1 || seatCount > vehicle.capacity)
  ) {
    return res.status(400).json({ message: 'Jumlah kursi tidak valid.' });
  }

  if (serviceType === 'rental' && count > vehicle.capacity) {
    return res.status(400).json({
      message: 'Jumlah penumpang melebihi kapasitas armada.'
    });
  }

  const clash = await conflictCheck({
    vehicle: vehicle._id,
    startDate,
    endDate
  });

  if (clash) return res.status(409).json({ message: clash });

  const days = Math.floor(
    (dateOnly(endDate) - dateOnly(startDate)) / 86400000
  ) + 1;

  const totalPrice = serviceType === 'rental'
    ? Number(vehicle.pricePerDay || 0) * days
    : Number(vehicle.pricePerSeat || 0) * seatCount;

  if (!Number.isFinite(totalPrice) || totalPrice <= 0) {
    return res.status(400).json({
      message: 'Harga untuk jenis layanan ini belum diatur owner.'
    });
  }

  const code = `JJ-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const booking = await Booking.create({
    code,
    customer: req.user._id,
    vehicle: vehicle._id,
    serviceType,
    startDate: dateOnly(startDate),
    endDate: dateOnly(endDate),
    pickup: String(pickup).trim(),
    destination: String(destination).trim(),
    contactPhone: String(contactPhone).trim().slice(0, 24),
    passengerCount: count,
    seats: serviceType === 'travel' ? seatCount : 0,
    customerNote: String(customerNote).slice(0, 1000),
    totalPrice,
    paymentMethod: 'whatsapp',
    paymentStatus: 'unpaid',
    dpPercent: 0,
    dpAmount: 0,
    remainingAmount: totalPrice,
    status: 'pending'
  });

  await booking.populate('vehicle', 'name category plateNumber');

  res.status(201).json({ booking });
}));

app.get('/api/bookings/mine', auth, allow('customer'), asyncRoute(async (req, res) => {
  res.json(
    await Booking.find({ customer: req.user._id })
      .populate('vehicle', 'name category')
      .populate('driver', 'name phone')
      .sort({ createdAt: -1 })
  );
}));

// Cloudflare R2 upload URL
app.post('/api/owner/uploads/presign', auth, allow('owner'), asyncRoute(async (req, res) => {
  if (!r2Ready) {
    return res.status(503).json({
      message: 'Cloudflare R2 belum dikonfigurasi pada environment backend.'
    });
  }

  const { fileName, contentType } = req.body || {};
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];

  if (!allowed.includes(contentType)) {
    return res.status(400).json({
      message: 'Format gambar harus JPG, PNG, atau WebP.'
    });
  }

  if (typeof fileName !== 'string' || !fileName.trim()) {
    return res.status(400).json({ message: 'Nama file tidak valid.' });
  }

  const ext = contentType === 'image/jpeg'
    ? 'jpg'
    : contentType === 'image/png' ? 'png' : 'webp';

  const key = `vehicles/${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;

  const command = new PutObjectCommand({
    Bucket: process.env.R2_BUCKET,
    Key: key,
    ContentType: contentType
  });

  const uploadUrl = await getSignedUrl(r2, command, { expiresIn: 300 });
  const publicBase = process.env.R2_PUBLIC_URL.replace(/\/$/, '');

  res.json({
    uploadUrl,
    publicUrl: `${publicBase}/${key}`,
    key
  });
}));

app.get('/api/owner/overview', auth, allow('owner'), asyncRoute(async (req, res) => {
  const [vehicles, drivers, pending, confirmed, revenue] = await Promise.all([
    Vehicle.countDocuments(),
    User.countDocuments({ role: 'driver' }),
    Booking.countDocuments({ status: 'pending' }),
    Booking.countDocuments({ status: 'confirmed' }),
    Booking.aggregate([
      { $match: { status: { $in: ['confirmed', 'completed'] } } },
      { $group: { _id: null, total: { $sum: '$totalPrice' } } }
    ])
  ]);

  res.json({
    vehicles,
    drivers,
    pending,
    confirmed,
    revenue: revenue[0]?.total || 0
  });
}));

app.get('/api/owner/vehicles', auth, allow('owner'), asyncRoute(async (req, res) => {
  res.json(await Vehicle.find().sort({ createdAt: -1 }));
}));

app.post('/api/owner/vehicles', auth, allow('owner'), asyncRoute(async (req, res) => {
  const v = await Vehicle.create(req.body);
  res.status(201).json(v);
}));

app.put('/api/owner/vehicles/:id', auth, allow('owner'), asyncRoute(async (req, res) => {
  const v = await Vehicle.findByIdAndUpdate(
    req.params.id,
    req.body,
    { new: true, runValidators: true }
  );

  if (!v) {
    return res.status(404).json({ message: 'Armada tidak ditemukan.' });
  }

  res.json(v);
}));

app.delete('/api/owner/vehicles/:id', auth, allow('owner'), asyncRoute(async (req, res) => {
  const used = await Booking.exists({
    vehicle: req.params.id,
    status: { $in: activeStatuses }
  });

  if (used) {
    return res.status(409).json({
      message: 'Armada masih memiliki jadwal aktif. Nonaktifkan saja.'
    });
  }

  await Vehicle.findByIdAndUpdate(req.params.id, { active: false });

  res.json({ message: 'Armada dinonaktifkan.' });
}));

app.get('/api/owner/drivers', auth, allow('owner'), asyncRoute(async (req, res) => {
  res.json(
    await User.find({ role: 'driver' })
      .select('-passwordHash')
      .sort({ name: 1 })
  );
}));

app.post('/api/owner/drivers', auth, allow('owner'), asyncRoute(async (req, res) => {
  const { name, email, password, phone = '' } = req.body;

  if (!name || !email || !password || password.length < 8) {
    return res.status(400).json({
      message: 'Nama, email, dan password minimal 8 karakter wajib diisi.'
    });
  }

  if (await User.exists({ email: email.toLowerCase() })) {
    return res.status(409).json({ message: 'Email sudah digunakan.' });
  }

  const u = await User.create({
    name,
    email: email.toLowerCase(),
    phone,
    passwordHash: await bcrypt.hash(password, 12),
    role: 'driver'
  });

  res.status(201).json(safeUser(u));
}));

app.get('/api/owner/bookings', auth, allow('owner'), asyncRoute(async (req, res) => {
  res.json(
    await Booking.find()
      .populate('customer', 'name email phone')
      .populate('vehicle', 'name category plateNumber')
      .populate('driver', 'name')
      .sort({ createdAt: -1 })
  );
}));

app.patch('/api/owner/bookings/:id', auth, allow('owner'), asyncRoute(async (req, res) => {
  const b = await Booking.findById(req.params.id);

  if (!b) {
    return res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
  }

  const { status, driverId, paymentStatus, amountPaid, paymentNote, ownerNote } = req.body;

  if (
    status &&
    !['pending', 'confirmed', 'rejected', 'completed', 'cancelled'].includes(status)
  ) {
    return res.status(400).json({ message: 'Status tidak valid.' });
  }

  if (driverId) {
    const d = await User.findOne({
      _id: driverId,
      role: 'driver',
      active: true
    });

    if (!d) {
      return res.status(400).json({ message: 'Sopir tidak ditemukan.' });
    }

    const clash = await conflictCheck({
      driver: d._id,
      startDate: b.startDate.toISOString().slice(0, 10),
      endDate: b.endDate.toISOString().slice(0, 10),
      excludeId: b._id
    });

    if (clash) return res.status(409).json({ message: clash });

    b.driver = d._id;
  }

  if (status === 'confirmed') {
    const clash = await conflictCheck({
      vehicle: b.vehicle,
      startDate: b.startDate.toISOString().slice(0, 10),
      endDate: b.endDate.toISOString().slice(0, 10),
      excludeId: b._id
    });

    if (clash) return res.status(409).json({ message: clash });
  }

  if (status) b.status = status;

  if (paymentStatus && ['unpaid', 'pending', 'dp_paid', 'partially_paid', 'paid', 'failed', 'refunded'].includes(paymentStatus)) {
    b.paymentStatus = paymentStatus;
  }

  if (amountPaid !== undefined) b.amountPaid = amountPaid;
  if (paymentNote !== undefined) b.paymentNote = paymentNote;
  if (ownerNote !== undefined) b.ownerNote = ownerNote;

  if (paymentStatus === 'paid') {
    b.paidAt = new Date();
  } else if (paymentStatus === 'unpaid') {
    b.paidAt = null;
  }

  await b.save();

  res.json(await b.populate('customer vehicle driver'));
}));

app.get('/api/driver/trips', auth, allow('driver'), asyncRoute(async (req, res) => {
  res.json(
    await Booking.find({ driver: req.user._id })
      .populate('customer', 'name phone')
      .populate('vehicle', 'name category plateNumber')
      .sort({ startDate: 1 })
  );
}));

app.patch('/api/driver/trips/:id/status', auth, allow('driver'), asyncRoute(async (req, res) => {
  const b = await Booking.findOne({
    _id: req.params.id,
    driver: req.user._id
  });

  if (!b) {
    return res.status(404).json({ message: 'Tugas tidak ditemukan.' });
  }

  if (!['confirmed', 'completed'].includes(req.body.status)) {
    return res.status(400).json({ message: 'Status tidak valid.' });
  }

  b.status = req.body.status;
  await b.save();

  res.json(b);
}));

app.use((err, req, res, next) => {
  console.error(err);

  if (err.code === 11000) {
    return res.status(409).json({ message: 'Data sudah digunakan.' });
  }

  if (err.name === 'ValidationError') {
    return res.status(400).json({ message: err.message });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({
      message: 'ID atau format data tidak valid.'
    });
  }

  res.status(500).json({ message: 'Terjadi kesalahan server.' });
});

async function start() {
  if (!process.env.MONGO_URI || !process.env.JWT_SECRET) {
    throw new Error('MONGO_URI dan JWT_SECRET wajib diisi di .env');
  }

  await mongoose.connect(process.env.MONGO_URI);
  await seedOwner();

  app.listen(port, () => {
    console.log(`Jawil Jundil API berjalan di port ${port}`);
  });
}

start().catch(e => {
  console.error(e);
  process.exit(1);
});
