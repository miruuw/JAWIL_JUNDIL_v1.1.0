
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';

import {
  S3Client,
  PutObjectCommand
} from '@aws-sdk/client-s3';

import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import {
  User,
  Vehicle,
  Booking
} from './models.js';

import {
  auth,
  allow
} from './middleware.js';

const app = express();

/* =====================================================
   1. CORS CONFIGURATION
===================================================== */

const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://192.168.101.12:5173',
  'http://192.168.101.13:5173',
  'https://jawilnjondil.vercel.app',
]);

const isAllowedOrigin = (origin) => {
  if (!origin) return true; // non-browser requests / health checks

  if (allowedOrigins.has(origin)) {
    return true;
  }

  // Izinkan alamat LAN pada subnet pengembangan yang sama saat IP DHCP berubah.
  if (/^http:\/\/192\.168\.101\.(?:[1-9]\d?|1\d\d|2[0-4]\d|25[0-4]):5173$/.test(origin)) {
    return true;
  }

  // Izinkan preview deployment Vercel proyek Jawil Jundil.
  return /^https:\/\/jawilnjondil-[a-z0-9-]+-miruuws-projects\.vercel\.app$/i.test(origin);
};

const corsOptions = {
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      return callback(null, true);
    }

    return callback(
      new Error(`Origin tidak diizinkan CORS: ${origin}`)
    );
  },

  credentials: false,

  methods: [
    'GET',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
    'OPTIONS'
  ],

  allowedHeaders: [
    'Content-Type',
    'Authorization'
  ],

  optionsSuccessStatus: 204
};

app.use(cors(corsOptions));

/* =====================================================
   2. CLOUDFLARE R2 CONFIGURATION
===================================================== */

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

/* =====================================================
   3. MIDDLEWARE
===================================================== */

app.use(helmet());

app.use(express.json({
  limit: '1mb'
}));

app.use('/api/auth', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40
}));

const port = process.env.PORT || 5000;

/* =====================================================
   4. HELPER FUNCTIONS
===================================================== */

const safeUser = u => ({
  id: u._id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  role: u.role
});

const tokenFor = u => jwt.sign(
  {
    sub: u._id.toString(),
    role: u.role
  },
  process.env.JWT_SECRET,
  {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  }
);

const asyncRoute = fn => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

const dateOnly = d =>
  new Date(`${d}T00:00:00.000Z`);

const dayAfter = d =>
  new Date(dateOnly(d).getTime() + 86400000);

const overlap = (aStart, aEnd, bStart, bEnd) =>
  new Date(aStart) < new Date(bEnd) &&
  new Date(aEnd) > new Date(bStart);

const activeStatuses = [
  'pending',
  'confirmed'
];

/* =====================================================
   5. BOOKING CONFLICT CHECK
===================================================== */

async function conflictCheck({
  vehicle,
  driver,
  startDate,
  endDate,
  excludeId = null
}) {
  const query = {
    status: {
      $in: activeStatuses
    },

    startDate: {
      $lt: dayAfter(endDate)
    },

    endDate: {
      $gte: dateOnly(startDate)
    }
  };

  if (excludeId) {
    query._id = {
      $ne: excludeId
    };
  }

  if (
    vehicle &&
    await Booking.exists({
      ...query,
      vehicle
    })
  ) {
    return 'Kendaraan sudah memiliki pesanan pada rentang tanggal tersebut.';
  }

  if (
    driver &&
    await Booking.exists({
      ...query,
      driver
    })
  ) {
    return 'Sopir sudah memiliki penugasan pada rentang tanggal tersebut.';
  }

  return null;
}

/* =====================================================
   6. CREATE INITIAL OWNER
===================================================== */

async function seedOwner() {
  const email = process.env.OWNER_EMAIL?.toLowerCase();
  const password = process.env.OWNER_PASSWORD;

  if (
    email &&
    password &&
    !await User.exists({ email })
  ) {
    const passwordHash = await bcrypt.hash(
      password,
      12
    );

    await User.create({
      name: process.env.OWNER_NAME || 'Owner',
      email,
      passwordHash,
      role: 'owner'
    });

    console.log(`Owner awal dibuat: ${email}`);
  }
}

/* =====================================================
   7. HEALTH CHECK
===================================================== */

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'Jawil Jundil API'
  });
});

/* =====================================================
   8. AUTH REGISTER
===================================================== */

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const {
    name,
    email,
    password,
    phone = ''
  } = req.body;

  if (
    !name ||
    !email ||
    !password ||
    password.length < 8
  ) {
    return res.status(400).json({
      message: 'Nama, email, dan password minimal 8 karakter wajib diisi.'
    });
  }

  const normalized = email.toLowerCase().trim();

  if (await User.exists({ email: normalized })) {
    return res.status(409).json({
      message: 'Email sudah terdaftar.'
    });
  }

  const user = await User.create({
    name,
    email: normalized,
    phone,

    passwordHash: await bcrypt.hash(
      password,
      12
    ),

    role: 'customer'
  });

  res.status(201).json({
    token: tokenFor(user),
    user: safeUser(user)
  });
}));

/* =====================================================
   9. AUTH LOGIN
===================================================== */

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const user = await User.findOne({
    email: String(req.body.email || '')
      .toLowerCase()
      .trim()
  });

  if (
    !user ||
    !await bcrypt.compare(
      req.body.password || '',
      user.passwordHash
    )
  ) {
    return res.status(401).json({
      message: 'Email atau password salah.'
    });
  }

  if (!user.active) {
    return res.status(403).json({
      message: 'Akun dinonaktifkan.'
    });
  }

  res.json({
    token: tokenFor(user),
    user: safeUser(user)
  });
}));

/* =====================================================
   10. AUTH CURRENT USER
===================================================== */

app.get('/api/auth/me', auth, (req, res) => {
  res.json({
    user: safeUser(req.user)
  });
});

/* =====================================================
   GEOAPIFY ADDRESS AUTOCOMPLETE
===================================================== */

app.post('/api/places/autocomplete', asyncRoute(async (req, res) => {
  const input = String(req.body?.input || '').trim();
  if (input.length < 3) return res.json({ suggestions: [] });
  if (!process.env.GEOAPIFY_API_KEY) {
    return res.status(503).json({ message: 'Geoapify belum dikonfigurasi di environment backend. Tambahkan GEOAPIFY_API_KEY.' });
  }

  const params = new URLSearchParams({
    text: input,
    format: 'json',
    filter: 'countrycode:id',
    lang: 'id',
    limit: '6',
    apiKey: process.env.GEOAPIFY_API_KEY,
  });

  let response;
  try {
    response = await fetch(`https://api.geoapify.com/v1/geocode/autocomplete?${params}`, {
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    return res.status(502).json({
      message: error.name === 'TimeoutError'
        ? 'Pencarian lokasi terlalu lama. Coba lagi.'
        : 'Backend tidak dapat menghubungi layanan pencarian lokasi.',
    });
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.message || data.error || '';
    return res.status(response.status === 429 ? 429 : 502).json({
      message: response.status === 401 || response.status === 403
        ? 'Geoapify menolak API key. Periksa GEOAPIFY_API_KEY pada Environment Render.'
        : response.status === 429
          ? 'Kuota pencarian lokasi sedang mencapai batas. Coba beberapa saat lagi.'
          : message || 'Rekomendasi lokasi tidak dapat dimuat. Coba kata kunci yang lebih lengkap.',
    });
  }

  const suggestions = (data.results || []).map((place) => ({
    placeId: place.place_id || `${place.lat},${place.lon}`,
    description: place.formatted || place.address_line1 || '',
    lat: Number(place.lat),
    lon: Number(place.lon),
  })).filter((item) => item.description && Number.isFinite(item.lat) && Number.isFinite(item.lon));

  res.json({ suggestions });
}));


/* =====================================================
   OPENROUTESERVICE ROAD DISTANCE QUOTE
===================================================== */

app.post('/api/routes/quote', asyncRoute(async (req, res) => {
  const {
    pickup,
    destination,
    pickupCoordinates,
    destinationCoordinates,
    vehicleId
  } = req.body || {};

  const validCoordinate = (point) =>
    point &&
    Number.isFinite(Number(point.lat)) &&
    Number.isFinite(Number(point.lon)) &&
    Math.abs(Number(point.lat)) <= 90 &&
    Math.abs(Number(point.lon)) <= 180;

  if (
    !String(pickup || '').trim() ||
    !String(destination || '').trim() ||
    !vehicleId ||
    !validCoordinate(pickupCoordinates) ||
    !validCoordinate(destinationCoordinates)
  ) {
    return res.status(400).json({
      message: 'Pilih lokasi penjemputan dan tujuan dari rekomendasi.'
    });
  }

  const apiKey = process.env.OPENROUTESERVICE_API_KEY;

  if (!apiKey) {
    console.error('[ORS DEBUG] API KEY TIDAK DITEMUKAN');

    return res.status(503).json({
      message: 'OPENROUTESERVICE_API_KEY belum tersedia di server.'
    });
  }

  const vehicle = await Vehicle.findOne({
    _id: vehicleId,
    active: true
  });

  if (!vehicle) {
    return res.status(404).json({
      message: 'Armada tidak ditemukan.'
    });
  }

  const coordinates = [
    [
      Number(pickupCoordinates.lon),
      Number(pickupCoordinates.lat)
    ],
    [
      Number(destinationCoordinates.lon),
      Number(destinationCoordinates.lat)
    ]
  ];

  console.log('[ORS DEBUG] REQUEST:', {
    pickup,
    destination,
    coordinates,
    vehicleId
  });

  let response;

  try {
    response = await fetch(
      'https://api.heigit.org/openrouteservice/v2/directions/driving-car',
      {
        method: 'POST',
        headers: {
          Authorization: apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          coordinates,
          instructions: false,
          units: 'm'
        }),
        signal: AbortSignal.timeout(20000)
      }
    );
  } catch (error) {
    console.error('[ORS DEBUG] CONNECTION ERROR:', error.message);

    return res.status(502).json({
      message: 'Backend gagal menghubungi openrouteservice.'
    });
  }

  const data = await response.json().catch(() => ({}));

  // DEBUG: melihat respons asli dari openrouteservice
  console.error('[ORS DEBUG] PROVIDER RESPONSE:', {
    status: response.status,
    data
  });

  const route = data.routes?.[0];

  if (!response.ok || !route?.summary) {
    const providerMessage =
      data.error?.message ||
      data.message ||
      'Tidak ada rute yang dapat ditemukan.';

    return res.status(422).json({
      message: providerMessage
    });
  }

  const distanceKm =
    Math.round(
      (Number(route.summary.distance || 0) / 1000) * 10
    ) / 10;

  const rate = Number(vehicle.distanceRatePerKm || 0);
  const minimum = Number(vehicle.minimumTripFare || 0);

  if (distanceKm <= 0 || rate <= 0) {
    return res.status(422).json({
      message: 'Tarif per kilometer armada belum diatur owner.'
    });
  }

  const oneWay = Math.max(
    minimum,
    Math.ceil(distanceKm * rate)
  );

  const durationSeconds = Number(route.summary.duration || 0);
  const hours = Math.floor(durationSeconds / 3600);
  const minutes = Math.round((durationSeconds % 3600) / 60);

  return res.json({
    distanceKm,
    ratePerKm: rate,
    minimumTripFare: minimum,
    oneWayEstimate: oneWay,
    roundTripEstimate: oneWay * 2,
    durationText: `${hours ? `${hours} jam ` : ''}${minutes} menit`
  });
}));

/* =====================================================
   11. PUBLIC VEHICLE LIST
===================================================== */

app.get('/api/vehicles', asyncRoute(async (req, res) => {
  const filter = {
    active: true
  };

  if (req.query.category) {
    filter.category = req.query.category;
  }

  const vehicles = await Vehicle.find(filter)
    .sort({
      category: 1,
      name: 1
    });

  res.json(vehicles);
}));

/* =====================================================
   12. PUBLIC BOOKING CALENDAR
===================================================== */

app.get('/api/calendar', asyncRoute(async (req, res) => {
  const {
    from,
    to
  } = req.query;

  if (
    !from ||
    !to ||
    new Date(from) > new Date(to)
  ) {
    return res.status(400).json({
      message: 'Rentang tanggal tidak valid.'
    });
  }

  const bookings = await Booking.find({
    status: {
      $in: activeStatuses
    },

    startDate: {
      $lt: dayAfter(to)
    },

    endDate: {
      $gte: dateOnly(from)
    }
  })
    .populate('vehicle', 'name category plateNumber')
    .select('vehicle startDate endDate serviceType status');

  res.json(
    bookings.map(b => ({
      vehicle: b.vehicle,
      startDate: b.startDate,
      endDate: b.endDate,
      serviceType: b.serviceType,
      status: b.status
    }))
  );
}));

/* =====================================================
   13. CUSTOMER CREATE BOOKING
===================================================== */

app.post('/api/bookings', auth, allow('customer'), asyncRoute(async (req, res) => {
  const {
    vehicleId,
    serviceType,
    rentalDriverOption = '',
    startDate,
    endDate,
    pickup,
    destination,
    pickupCoordinates = {},
    destinationCoordinates = {},
    contactPhone = '',
    passengerCount,
    seats = 0,
    customerNote = '',
    paymentPlan = 'on_trip',
    paymentTiming = 'departure',
    dpAmount = 0,
    routeDistanceKm = 0,
    distanceRatePerKm = 0,
    tripDirection = 'pending',
    quotedOneWay = 0,
    quotedRoundTrip = 0
  } = req.body;

  const vehicle = await Vehicle.findOne({
    _id: vehicleId,
    active: true
  });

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
    return res.status(400).json({
      message: 'Data pemesanan belum lengkap.'
    });
  }

  if (
    dateOnly(startDate) > dateOnly(endDate) ||
    dateOnly(startDate) < dateOnly(
      new Date().toISOString().slice(0, 10)
    )
  ) {
    return res.status(400).json({
      message: 'Tanggal perjalanan tidak valid.'
    });
  }

  const count = Number(passengerCount);
  const seatCount = Number(seats);

  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > vehicle.capacity
  ) {
    return res.status(400).json({
      message: `Jumlah penumpang harus 1 sampai ${vehicle.capacity}.`
    });
  }

  if (
    serviceType === 'travel' &&
    (
      !Number.isInteger(seatCount) ||
      seatCount < 1 ||
      seatCount > vehicle.capacity
    )
  ) {
    return res.status(400).json({
      message: 'Jumlah kursi tidak valid.'
    });
  }

  if (
    !['dp', 'full', 'on_trip'].includes(paymentPlan)
  ) {
    return res.status(400).json({
      message: 'Pilihan pembayaran tidak valid.'
    });
  }

  if (
    !['departure', 'return'].includes(paymentTiming)
  ) {
    return res.status(400).json({
      message: 'Waktu pembayaran tidak valid.'
    });
  }

  const clash = await conflictCheck({
    vehicle: vehicle._id,
    startDate,
    endDate
  });

  if (clash) {
    return res.status(409).json({
      message: clash
    });
  }

  const days = Math.floor(
    (
      dateOnly(endDate) -
      dateOnly(startDate)
    ) / 86400000
  ) + 1;

  let distance = 0;
  let rate = 0;
  let oneWayPrice = 0;
  let roundTripPrice = 0;
  let rentalRate = 0;

  if (serviceType === 'rental') {
    if (!vehicle.rentalEnabled) {
      return res.status(400).json({ message: 'Armada ini tidak tersedia untuk layanan sewa.' });
    }
    if (!['with_driver', 'without_driver'].includes(rentalDriverOption)) {
      return res.status(400).json({ message: 'Pilih sewa dengan sopir atau tanpa sopir.' });
    }
    rentalRate = rentalDriverOption === 'with_driver'
      ? Number(vehicle.rentalWithDriverPricePerDay || vehicle.pricePerDay || 0)
      : Number(vehicle.rentalWithoutDriverPricePerDay || 0);
    if (!Number.isFinite(rentalRate) || rentalRate <= 0) {
      return res.status(400).json({ message: 'Harga sewa untuk pilihan tersebut belum diatur oleh owner.' });
    }
    oneWayPrice = rentalRate * days;
    roundTripPrice = oneWayPrice;
  } else {
    if (!vehicle.travelEnabled) {
      return res.status(400).json({ message: 'Armada ini tidak tersedia untuk layanan travel.' });
    }
    const validCoordinate = (point) => point &&
      Number.isFinite(Number(point.lat)) && Number.isFinite(Number(point.lon)) &&
      Math.abs(Number(point.lat)) <= 90 && Math.abs(Number(point.lon)) <= 180;
    if (!validCoordinate(pickupCoordinates) || !validCoordinate(destinationCoordinates)) {
      return res.status(400).json({ message: 'Pilih ulang lokasi penjemputan dan tujuan dari rekomendasi agar koordinatnya valid.' });
    }
    distance = Number(routeDistanceKm);
    rate = Number(vehicle.distanceRatePerKm || 0);
    const minimum = Number(vehicle.minimumTripFare || 0);
    oneWayPrice = Math.max(minimum, Math.ceil(distance * rate));
    roundTripPrice = oneWayPrice * 2;
    if (!Number.isFinite(distance) || distance <= 0 || rate <= 0 || Number(distanceRatePerKm) !== rate) {
      return res.status(400).json({ message: 'Estimasi rute belum valid. Hitung ulang jarak dan harga sebelum mengirim booking.' });
    }
    if (Math.abs(Number(quotedOneWay) - oneWayPrice) > 1 || Math.abs(Number(quotedRoundTrip) - roundTripPrice) > 1) {
      return res.status(400).json({ message: 'Estimasi harga berubah. Silakan hitung ulang rute.' });
    }
  }
  const totalPrice = oneWayPrice;

  let plannedDp = 0;

  if (paymentPlan === 'dp') {
    plannedDp = Number(dpAmount);

    if (
      !Number.isFinite(plannedDp) ||
      plannedDp <= 0 ||
      plannedDp > totalPrice
    ) {
      return res.status(400).json({
        message: 'Nominal DP harus lebih dari 0 dan tidak boleh melebihi total harga.'
      });
    }
  }

  if (paymentPlan === 'full') {
    plannedDp = totalPrice;
  }

  if (paymentPlan === 'on_trip') {
    plannedDp = 0;
  }

  const code = `JJ-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const booking = await Booking.create({
    code,
    customer: req.user._id,
    vehicle: vehicle._id,
    serviceType,
    rentalDriverOption: serviceType === 'rental' ? rentalDriverOption : '',
    rentalPricePerDaySnapshot: serviceType === 'rental' ? rentalRate : 0,

    startDate: dateOnly(startDate),
    endDate: dateOnly(endDate),

    pickup: String(pickup).trim(),
    destination: String(destination).trim(),
    pickupLat: Number(pickupCoordinates.lat) || 0,
    pickupLon: Number(pickupCoordinates.lon) || 0,
    destinationLat: Number(destinationCoordinates.lat) || 0,
    destinationLon: Number(destinationCoordinates.lon) || 0,
    routeDistanceKm: distance,
    distanceRatePerKm: rate,
    tripDirection: 'pending',
    oneWayEstimate: oneWayPrice,
    roundTripEstimate: roundTripPrice,
    finalPriceConfirmed: false,

    contactPhone: String(contactPhone).trim().slice(0, 24),

    passengerCount: count,
    seats: serviceType === 'travel' ? seatCount : 0,

    customerNote: String(customerNote).slice(0, 1000),

    totalPrice,

    paymentMethod: 'whatsapp',
    paymentPlan,
    paymentTiming,

    dpPercent: 0,
    dpAmount: plannedDp,

    amountPaid: 0,
    remainingAmount: totalPrice,

    paymentStatus: 'unpaid',
    status: 'pending'
  });

  await booking.populate(
    'vehicle',
    'name category plateNumber'
  );

  res.status(201).json({
    booking
  });
}));

/* =====================================================
   14. CUSTOMER BOOKING HISTORY
===================================================== */

app.get('/api/bookings/mine', auth, allow('customer'), asyncRoute(async (req, res) => {
  const bookings = await Booking.find({
    customer: req.user._id
  })
    .populate('vehicle', 'name category')
    .populate('driver', 'name phone')
    .sort({
      createdAt: -1
    });

  res.json(bookings);
}));

/* =====================================================
   15. CLOUDFLARE R2 UPLOAD (SERVER PROXY)
   Browser mengirim file ke API; API yang mengirim ke R2.
   Cara ini menghindari CORS PUT langsung dari browser ke bucket.
===================================================== */

app.put(
  '/api/owner/uploads/direct',
  auth,
  allow('owner'),
  express.raw({ type: 'image/*', limit: '8mb' }),
  asyncRoute(async (req, res) => {
    if (!r2Ready || !r2) {
      return res.status(503).json({
        message: 'Cloudflare R2 belum dikonfigurasi pada environment backend.'
      });
    }

    const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const extensionByType = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp'
    };
    const extension = extensionByType[contentType];

    if (!extension) {
      return res.status(400).json({
        message: 'Format gambar harus JPG, PNG, atau WebP.'
      });
    }

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ message: 'File gambar kosong atau tidak terbaca.' });
    }

    if (req.body.length > 8 * 1024 * 1024) {
      return res.status(413).json({ message: 'Ukuran gambar maksimal 8 MB.' });
    }

    // Validasi signature file agar ekstensi/MIME palsu tidak tersimpan sebagai gambar.
    const isJpeg = req.body.length >= 3 &&
      req.body[0] === 0xff && req.body[1] === 0xd8 && req.body[2] === 0xff;
    const isPng = req.body.length >= 8 &&
      req.body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isWebp = req.body.length >= 12 &&
      req.body.toString('ascii', 0, 4) === 'RIFF' &&
      req.body.toString('ascii', 8, 12) === 'WEBP';

    if (
      (contentType === 'image/jpeg' && !isJpeg) ||
      (contentType === 'image/png' && !isPng) ||
      (contentType === 'image/webp' && !isWebp)
    ) {
      return res.status(400).json({ message: 'Isi file tidak sesuai dengan format gambar yang dipilih.' });
    }

    const key = `vehicles/${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${extension}`;
    const publicBase = String(process.env.R2_PUBLIC_URL || '').replace(/\/$/, '');

    await r2.send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: key,
      Body: req.body,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable'
    }));

    return res.status(201).json({
      publicUrl: `${publicBase}/${key}`,
      key
    });
  })
);

/* =====================================================
   16. CLOUDFLARE R2 PRESIGNED UPLOAD (BACKWARD COMPATIBILITY)
===================================================== */

app.post('/api/owner/uploads/presign', auth, allow('owner'), asyncRoute(async (req, res) => {
  if (!r2Ready) {
    return res.status(503).json({
      message: 'Cloudflare R2 belum dikonfigurasi pada environment backend.'
    });
  }

  const {
    fileName,
    contentType,
    fileSize
  } = req.body || {};

  const allowed = [
    'image/jpeg',
    'image/png',
    'image/webp'
  ];

  if (!allowed.includes(contentType)) {
    return res.status(400).json({
      message: 'Format gambar harus JPG, PNG, atau WebP.'
    });
  }

  if (
    typeof fileName !== 'string' ||
    !fileName.trim()
  ) {
    return res.status(400).json({
      message: 'Nama file tidak valid.'
    });
  }

  const size = Number(fileSize);
  const maxImageSize = 8 * 1024 * 1024;

  if (!Number.isFinite(size) || size <= 0 || size > maxImageSize) {
    return res.status(400).json({
      message: 'Ukuran gambar harus lebih dari 0 dan maksimal 8 MB.'
    });
  }

  const ext = contentType === 'image/jpeg'
    ? 'jpg'
    : contentType === 'image/png'
      ? 'png'
      : 'webp';

  const key = `vehicles/${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;

  const command = new PutObjectCommand({
    Bucket: process.env.R2_BUCKET,
    Key: key,
    ContentType: contentType
  });

  const uploadUrl = await getSignedUrl(
    r2,
    command,
    {
      expiresIn: 300
    }
  );

  const publicBase = process.env.R2_PUBLIC_URL
    .replace(/\/$/, '');

  res.json({
    uploadUrl,
    publicUrl: `${publicBase}/${key}`,
    key
  });
}));

/* =====================================================
   16. OWNER DASHBOARD OVERVIEW
===================================================== */

app.get('/api/owner/overview', auth, allow('owner'), asyncRoute(async (req, res) => {
  const [
    vehicles,
    drivers,
    pending,
    confirmed,
    revenue
  ] = await Promise.all([
    Vehicle.countDocuments(),

    User.countDocuments({
      role: 'driver'
    }),

    Booking.countDocuments({
      status: 'pending'
    }),

    Booking.countDocuments({
      status: 'confirmed'
    }),

    Booking.aggregate([
      {
        $match: {
          status: {
            $in: [
              'confirmed',
              'completed'
            ]
          }
        }
      },
      {
        $group: {
          _id: null,
          total: {
            $sum: '$amountPaid'
          }
        }
      }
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

/* =====================================================
   17. OWNER VEHICLE LIST
===================================================== */

app.get('/api/owner/vehicles', auth, allow('owner'), asyncRoute(async (req, res) => {
  const vehicles = await Vehicle.find()
    .sort({
      createdAt: -1
    });

  res.json(vehicles);
}));

/* =====================================================
   18. OWNER ADD VEHICLE
===================================================== */

const vehicleFields = [
  'name', 'category', 'plateNumber', 'capacity', 'description', 'imageUrl',
  'rentalEnabled', 'travelEnabled', 'rentalWithDriverPricePerDay',
  'rentalWithoutDriverPricePerDay', 'pricePerDay', 'pricePerSeat',
  'distanceRatePerKm', 'minimumTripFare', 'active'
];

function sanitizeVehiclePayload(body = {}) {
  const payload = {};
  for (const field of vehicleFields) {
    if (Object.prototype.hasOwnProperty.call(body, field)) payload[field] = body[field];
  }

  for (const field of [
    'capacity', 'rentalWithDriverPricePerDay', 'rentalWithoutDriverPricePerDay',
    'pricePerDay', 'pricePerSeat', 'distanceRatePerKm', 'minimumTripFare'
  ]) {
    if (payload[field] !== undefined) {
      const value = Number(payload[field]);
      if (!Number.isFinite(value) || value < 0) {
        const error = new Error(`Nilai ${field} tidak valid.`);
        error.status = 400;
        throw error;
      }
      payload[field] = value;
    }
  }

  for (const field of ['rentalEnabled', 'travelEnabled', 'active']) {
    if (payload[field] !== undefined) payload[field] = Boolean(payload[field]);
  }

  for (const field of ['name', 'category', 'plateNumber', 'description', 'imageUrl']) {
    if (typeof payload[field] === 'string') payload[field] = payload[field].trim();
  }

  if (payload.imageUrl && !/^https:\/\//i.test(payload.imageUrl)) {
    const error = new Error('URL foto armada harus menggunakan HTTPS.');
    error.status = 400;
    throw error;
  }
  if (payload.name !== undefined && !payload.name) {
    const error = new Error('Nama armada wajib diisi.');
    error.status = 400;
    throw error;
  }
  if (payload.plateNumber !== undefined && !payload.plateNumber) {
    const error = new Error('Nomor polisi wajib diisi.');
    error.status = 400;
    throw error;
  }
  return payload;
}

app.post('/api/owner/vehicles', auth, allow('owner'), asyncRoute(async (req, res) => {
  const payload = sanitizeVehiclePayload(req.body);
  const vehicle = await Vehicle.create(payload);
  res.status(201).json(vehicle);
}));

/* =====================================================
   19. OWNER UPDATE VEHICLE
===================================================== */

app.put('/api/owner/vehicles/:id', auth, allow('owner'), asyncRoute(async (req, res) => {
  const payload = sanitizeVehiclePayload(req.body);

  const vehicle = await Vehicle.findByIdAndUpdate(
    req.params.id,
    { $set: payload },
    {
      new: true,
      runValidators: true,
      context: 'query'
    }
  );

  if (!vehicle) {
    return res.status(404).json({
      message: 'Armada tidak ditemukan.'
    });
  }

  res.json(vehicle);
}));

/* =====================================================
   20. OWNER DELETE / DEACTIVATE VEHICLE
===================================================== */

app.delete('/api/owner/vehicles/:id', auth, allow('owner'), asyncRoute(async (req, res) => {
  const used = await Booking.exists({
    vehicle: req.params.id,
    status: {
      $in: activeStatuses
    }
  });

  if (used) {
    return res.status(409).json({
      message: 'Armada masih memiliki jadwal aktif. Nonaktifkan saja.'
    });
  }

  await Vehicle.findByIdAndUpdate(
    req.params.id,
    {
      active: false
    }
  );

  res.json({
    message: 'Armada dinonaktifkan.'
  });
}));

/* =====================================================
   21. OWNER DRIVER LIST
===================================================== */

app.get('/api/owner/drivers', auth, allow('owner'), asyncRoute(async (req, res) => {
  const drivers = await User.find({
    role: 'driver'
  })
    .select('-passwordHash')
    .sort({
      name: 1
    });

  res.json(drivers);
}));

/* =====================================================
   22. OWNER ADD DRIVER
===================================================== */

app.post('/api/owner/drivers', auth, allow('owner'), asyncRoute(async (req, res) => {
  const {
    name,
    email,
    password,
    phone = ''
  } = req.body;

  if (
    !name ||
    !email ||
    !password ||
    password.length < 8
  ) {
    return res.status(400).json({
      message: 'Nama, email, dan password minimal 8 karakter wajib diisi.'
    });
  }

  const normalizedEmail = email.toLowerCase().trim();

  if (await User.exists({
    email: normalizedEmail
  })) {
    return res.status(409).json({
      message: 'Email sudah digunakan.'
    });
  }

  const user = await User.create({
    name,
    email: normalizedEmail,
    phone,
    passwordHash: await bcrypt.hash(
      password,
      12
    ),
    role: 'driver'
  });

  res.status(201).json(
    safeUser(user)
  );
}));

/* =====================================================
   23. OWNER BOOKING LIST
===================================================== */

app.get('/api/owner/bookings', auth, allow('owner'), asyncRoute(async (req, res) => {
  const bookings = await Booking.find()
    .populate('customer', 'name email phone')
    .populate('vehicle', 'name category plateNumber')
    .populate('driver', 'name')
    .sort({
      createdAt: -1
    });

  res.json(bookings);
}));

/* =====================================================
   24. OWNER UPDATE BOOKING AND PAYMENT
===================================================== */

app.patch('/api/owner/bookings/:id', auth, allow('owner'), asyncRoute(async (req, res) => {
  const booking = await Booking.findById(req.params.id);

  if (!booking) {
    return res.status(404).json({
      message: 'Pesanan tidak ditemukan.'
    });
  }

  const {
    status,
    driverId,
    paymentStatus,
    amountPaid,
    paymentNote,
    ownerNote,
    tripDirection,
    finalPrice
  } = req.body;

  const validStatuses = [
    'pending',
    'confirmed',
    'rejected',
    'completed',
    'cancelled'
  ];

  const validPaymentStatuses = [
    'unpaid',
    'pending',
    'dp_paid',
    'partially_paid',
    'paid',
    'failed',
    'refunded'
  ];

  if (
    status !== undefined &&
    !validStatuses.includes(status)
  ) {
    return res.status(400).json({
      message: 'Status pesanan tidak valid.'
    });
  }

  if (
    paymentStatus !== undefined &&
    !validPaymentStatuses.includes(paymentStatus)
  ) {
    return res.status(400).json({
      message: 'Status pembayaran tidak valid.'
    });
  }

  if (driverId !== undefined) {
    if (driverId === '') {
      booking.driver = null;
    } else {
      const driver = await User.findOne({
        _id: driverId,
        role: 'driver',
        active: true
      });

      if (!driver) {
        return res.status(400).json({
          message: 'Sopir tidak ditemukan.'
        });
      }

      const clash = await conflictCheck({
        driver: driver._id,

        startDate: booking.startDate.toISOString().slice(0, 10),
        endDate: booking.endDate.toISOString().slice(0, 10),

        excludeId: booking._id
      });

      if (clash) {
        return res.status(409).json({
          message: clash
        });
      }

      booking.driver = driver._id;
    }
  }

  if (status === 'confirmed') {
    const clash = await conflictCheck({
      vehicle: booking.vehicle,

      startDate: booking.startDate.toISOString().slice(0, 10),
      endDate: booking.endDate.toISOString().slice(0, 10),

      excludeId: booking._id
    });

    if (clash) {
      return res.status(409).json({
        message: clash
      });
    }
  }

  if (tripDirection !== undefined) {
    if (!['one_way', 'round_trip'].includes(tripDirection)) return res.status(400).json({ message: 'Jenis perjalanan tidak valid.' });
    booking.tripDirection = tripDirection;
    if (finalPrice === undefined) booking.totalPrice = tripDirection === 'round_trip' ? booking.roundTripEstimate : booking.oneWayEstimate;
    booking.finalPriceConfirmed = true;
  }
  if (finalPrice !== undefined) {
    const price = Number(finalPrice);
    if (!Number.isFinite(price) || price < 0) return res.status(400).json({ message: 'Harga final tidak valid.' });
    booking.totalPrice = price;
    booking.finalPriceConfirmed = true;
  }

  if (tripDirection !== undefined || finalPrice !== undefined) {
    if (Number(booking.amountPaid || 0) > Number(booking.totalPrice || 0)) {
      return res.status(400).json({ message: 'Harga final tidak boleh lebih kecil dari pembayaran yang sudah diterima.' });
    }
    booking.remainingAmount = Math.max(0, Number(booking.totalPrice || 0) - Number(booking.amountPaid || 0));
    if (booking.remainingAmount === 0 && Number(booking.amountPaid || 0) > 0) booking.paymentStatus = 'paid';
    else if (Number(booking.amountPaid || 0) > 0) booking.paymentStatus = 'partially_paid';
    else booking.paymentStatus = 'unpaid';
  }

  if (status !== undefined) {
    booking.status = status;
  }

  if (amountPaid !== undefined) {
    const paid = Number(amountPaid);

    if (
      !Number.isFinite(paid) ||
      paid < 0 ||
      paid > Number(booking.totalPrice)
    ) {
      return res.status(400).json({
        message: 'Jumlah pembayaran tidak valid.'
      });
    }

    booking.amountPaid = paid;

    booking.remainingAmount = Math.max(
      0,
      Number(booking.totalPrice) - paid
    );

    if (paid === 0) {
      booking.paymentStatus = 'unpaid';
      booking.paidAt = null;
    } else if (paid >= Number(booking.totalPrice)) {
      booking.paymentStatus = 'paid';
      booking.paidAt = new Date();
    } else {
      booking.paymentStatus = 'partially_paid';
      booking.paidAt = null;
    }
  } else if (paymentStatus !== undefined) {
    booking.paymentStatus = paymentStatus;

    if (paymentStatus === 'paid') {
      booking.amountPaid = booking.totalPrice;
      booking.remainingAmount = 0;
      booking.paidAt = new Date();
    }
  }

  if (paymentNote !== undefined) {
    booking.paymentNote = String(paymentNote).slice(0, 1000);
  }

  if (ownerNote !== undefined) {
    booking.ownerNote = String(ownerNote).slice(0, 1000);
  }

  await booking.save();

  await booking.populate([
    {
      path: 'customer',
      select: 'name email phone'
    },
    {
      path: 'vehicle',
      select: 'name category plateNumber'
    },
    {
      path: 'driver',
      select: 'name'
    }
  ]);

  res.json({
    booking
  });
}));

/* =====================================================
   25. DRIVER TRIP LIST
===================================================== */

app.get('/api/driver/trips', auth, allow('driver'), asyncRoute(async (req, res) => {
  const trips = await Booking.find({
    driver: req.user._id
  })
    .populate('customer', 'name phone')
    .populate('vehicle', 'name category plateNumber')
    .sort({
      startDate: 1
    });

  res.json(trips);
}));

/* =====================================================
   26. DRIVER UPDATE TRIP STATUS
===================================================== */

app.patch('/api/driver/trips/:id/status', auth, allow('driver'), asyncRoute(async (req, res) => {
  const booking = await Booking.findOne({
    _id: req.params.id,
    driver: req.user._id
  });

  if (!booking) {
    return res.status(404).json({
      message: 'Tugas tidak ditemukan.'
    });
  }

  if (
    !['confirmed', 'completed'].includes(
      req.body.status
    )
  ) {
    return res.status(400).json({
      message: 'Status tidak valid.'
    });
  }

  booking.status = req.body.status;

  await booking.save();

  res.json(booking);
}));

/* =====================================================
   27. GLOBAL ERROR HANDLER
===================================================== */

app.use((err, req, res, next) => {
  console.error(err);

  if (err.code === 11000) {
    return res.status(409).json({
      message: 'Data sudah digunakan.'
    });
  }

  if (err.name === 'ValidationError') {
    return res.status(400).json({
      message: err.message
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({
      message: 'ID atau format data tidak valid.'
    });
  }

  if (err.status === 413 || err.statusCode === 413) {
    return res.status(413).json({
      message: 'Ukuran gambar terlalu besar. Maksimal 8 MB.'
    });
  }

  if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ message: err.message });
  }

  res.status(500).json({
    message: 'Terjadi kesalahan server.'
  });
});

/* =====================================================
   28. START SERVER
===================================================== */

async function start() {
  if (
    !process.env.MONGO_URI ||
    !process.env.JWT_SECRET
  ) {
    throw new Error(
      'MONGO_URI dan JWT_SECRET wajib diisi di .env'
    );
  }

  await mongoose.connect(
    process.env.MONGO_URI
  );

  console.log('MongoDB berhasil terhubung.');

  await seedOwner();

  app.listen(port, () => {
    console.log(
      `Jawil Jundil API berjalan di port ${port}`
    );

    console.log(
      `Cloudflare R2: ${r2Ready ? 'Aktif' : 'Belum dikonfigurasi'}`
    );
  });
}

start().catch(error => {
  console.error(error);
  process.exit(1);
});
