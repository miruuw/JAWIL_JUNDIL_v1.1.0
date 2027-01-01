import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BusFront,
  CarFront,
  CalendarDays,
  Menu,
  LogIn,
  LogOut,
  Users,
  Plus,
  ArrowRight,
  ShieldCheck,
  Edit3,
  Trash2,
  Save,
  X,
  MessageCircle,
  Info,
} from "lucide-react";
import "./style.css";

const PRODUCTION_API_URL = "https://jawil-jundil-api.onrender.com/api";
const configuredApiUrl = String(import.meta.env.VITE_API_URL || "").trim();
const localApiUrl = "http://localhost:5000/api";

// Jika Vercel tidak sengaja diberi URL localhost, paksa gunakan API Render.
const API = (
  !import.meta.env.DEV &&
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(configuredApiUrl)
    ? PRODUCTION_API_URL
    : configuredApiUrl ||
      (import.meta.env.DEV ? localApiUrl : PRODUCTION_API_URL)
).replace(/\/+$/, "");

const WA_OWNER = String(import.meta.env.VITE_OWNER_WHATSAPP || "").replace(
  /\D/g,
  "",
);

const money = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");

const emptyVehicle = {
  name: "",
  category: "Mobil",
  plateNumber: "",
  capacity: 5,
  pricePerDay: "",
  pricePerSeat: "",
  description: "",
  imageUrl: "",
};

const emptyBooking = {
  serviceType: "rental",
  vehicleId: "",
  startDate: "",
  endDate: "",
  pickup: "",
  destination: "",
  contactPhone: "",
  passengerCount: 1,
  seats: 1,
  customerNote: "",
};

async function request(path, { token, ...opts } = {}) {
  const headers = { ...(opts.headers || {}) };

  if (
    opts.body !== undefined &&
    opts.body !== null &&
    !(opts.body instanceof FormData) &&
    !headers["Content-Type"]
  ) {
    headers["Content-Type"] = "application/json";
  }

  if (token) headers.Authorization = `Bearer ${token}`;

  const url = `${API}${path.startsWith("/") ? path : `/${path}`}`;
  let response;

  try {
    response = await fetch(url, { ...opts, headers });
  } catch (error) {
    console.error("API network error:", url, error);
    throw new Error(
      `Tidak bisa menghubungi server (${API}). Periksa koneksi Render, URL API Vercel, dan konfigurasi CORS.`,
    );
  }

  const raw = await response.text();
  let data = {};

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = {
      message: raw.slice(0, 250) || "Server mengirim respons yang tidak valid.",
    };
  }

  if (!response.ok) {
    throw new Error(data.message || `Permintaan gagal (${response.status})`);
  }

  return data;
}

function whatsappLink(phone, message) {
  const number = String(phone || "").replace(/\D/g, "");

  return number
    ? `https://wa.me/${number}?text=${encodeURIComponent(message)}`
    : "";
}

function App() {
  const [token, setToken] = useState(
    () => localStorage.getItem("jj_token") || "",
  );

  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("jj_user") || "null");
    } catch {
      return null;
    }
  });

  const [vehicles, setVehicles] = useState([]),
    [bookings, setBookings] = useState([]),
    [drivers, setDrivers] = useState([]),
    [overview, setOverview] = useState({});

  const [page, setPage] = useState("home"),
    [modal, setModal] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");

  const [form, setForm] = useState(emptyBooking),
    [authForm, setAuthForm] = useState({
      name: "",
      email: "",
      password: "",
      phone: "",
    }),
    [driverForm, setDriverForm] = useState({
      name: "",
      email: "",
      password: "",
      phone: "",
    });

  const [vehicleForm, setVehicleForm] = useState(emptyVehicle),
    [editingId, setEditingId] = useState(""),
    [uploading, setUploading] = useState(false);

  const [imagePreview, setImagePreview] = useState("");
  const [fleetHelp, setFleetHelp] = useState(true);

  // Bersihkan URL preview lokal agar memori browser tidak terus bertambah.
  useEffect(() => {
    return () => {
      if (imagePreview.startsWith("blob:")) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  const today = new Date().toLocaleDateString("en-CA");

  const update = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const saveSession = (d) => {
    setToken(d.token);
    setUser(d.user);

    localStorage.setItem("jj_token", d.token);
    localStorage.setItem("jj_user", JSON.stringify(d.user));

    setModal("");
    setNotice("Berhasil masuk.");
  };

  const logout = () => {
    setToken("");
    setUser(null);

    localStorage.removeItem("jj_token");
    localStorage.removeItem("jj_user");

    setBookings([]);
    setPage("home");
  };

  async function loadPublic() {
    try {
      setVehicles(await request("/vehicles"));
    } catch (e) {
      setError(e.message);
    }
  }

  async function loadRole() {
    if (!token || !user) return;

    try {
      if (user.role === "customer") {
        setBookings(await request("/bookings/mine", { token }));
      }

      if (user.role === "owner") {
        const [o, v, b, d] = await Promise.all([
          request("/owner/overview", { token }),
          request("/owner/vehicles", { token }),
          request("/owner/bookings", { token }),
          request("/owner/drivers", { token }),
        ]);

        setOverview(o);
        setVehicles(v);
        setBookings(b);
        setDrivers(d);
      }

      if (user.role === "driver") {
        setBookings(await request("/driver/trips", { token }));
      }
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    loadPublic();
  }, []);

  useEffect(() => {
    loadRole();
  }, [token, user?.role]);

  async function authSubmit(e) {
    e.preventDefault();
    setError("");

    try {
      const d = await request(
        modal === "register" ? "/auth/register" : "/auth/login",
        {
          method: "POST",
          body: JSON.stringify(authForm),
        },
      );

      saveSession(d);
    } catch (e) {
      setError(e.message);
    }
  }

  async function book(e) {
    e.preventDefault();
    setError("");

    if (!user) {
      setModal("login");
      setNotice("Silakan masuk atau daftar sebelum mengirim pemesanan.");
      return;
    }

    if (!WA_OWNER) {
      setError(
        "Nomor WhatsApp owner belum dikonfigurasi. Owner perlu mengisi VITE_OWNER_WHATSAPP di client/.env.",
      );
      return;
    }

    try {
      const d = await request("/bookings", {
        token,
        method: "POST",
        body: JSON.stringify(form),
      });

      const b = d.booking;

      const msg = [
        "*PERMINTAAN PEMESANAN JAWIL JUNDIL*",
        `Kode booking: ${b.code}`,
        `Nama: ${user.name}`,
        `Telepon: ${form.contactPhone || user.phone || "-"}`,
        `Email: ${user.email}`,
        `Layanan: ${b.serviceType === "rental" ? "Sewa kendaraan" : "Travel per kursi"}`,
        `Armada: ${b.vehicle?.name || vehicles.find((v) => v._id === form.vehicleId)?.name || "-"}`,
        `Tanggal: ${form.startDate} s.d. ${form.endDate}`,
        `Penjemputan: ${form.pickup}`,
        `Tujuan: ${form.destination}`,
        `Jumlah penumpang: ${form.passengerCount}`,
        `Jumlah kursi: ${form.serviceType === "travel" ? form.seats : "-"}`,
        `Estimasi total: ${money(b.totalPrice)}`,
        `Catatan: ${form.customerNote || "-"}`,
        "",
        "Mohon konfirmasi ketersediaan, harga final, dan instruksi pembayaran melalui WhatsApp ini.",
      ].join("\n");

      setNotice(
        `Pesanan ${b.code} sudah tercatat. WhatsApp akan dibuka untuk mengirim detail ke owner.`,
      );

      window.location.assign(whatsappLink(WA_OWNER, msg));

      setForm(emptyBooking);
      await loadRole();
    } catch (e) {
      setError(e.message);
    }
  }

  async function uploadImage(file) {
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      setError("Format gambar harus JPG, PNG, atau WebP.");
      return;
    }

    if (file.size <= 0 || file.size > 8 * 1024 * 1024) {
      setError("Ukuran gambar harus lebih dari 0 dan maksimal 8 MB.");
      return;
    }

    // Tampilkan preview langsung dari file lokal, tanpa menunggu upload R2.
    const localPreview = URL.createObjectURL(file);
    setImagePreview(localPreview);

    setUploading(true);
    setError("");

    try {
      // Upload melalui backend agar browser tidak perlu mengirim PUT langsung ke R2.
      const response = await fetch(`${API}/owner/uploads/direct`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": file.type,
        },
        body: file,
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || `Upload foto gagal (${response.status}).`);
      }
      if (!result.publicUrl) {
        throw new Error("Server tidak mengembalikan URL publik foto.");
      }

      setVehicleForm((f) => ({
        ...f,
        imageUrl: result.publicUrl,
      }));

      setImagePreview(result.publicUrl);
      setNotice(
        "Foto berhasil diunggah dan siap disimpan bersama data armada.",
      );
    } catch (e) {
      console.error("Upload image error:", e);
      setError(e.message || "Gagal mengunggah gambar.");
    } finally {
      setUploading(false);
    }
  }

  async function saveVehicle(e) {
    e.preventDefault();
    setError("");

    if (uploading) {
      setError("Tunggu sampai upload gambar selesai.");
      return;
    }

    if (imagePreview.startsWith("blob:")) {
      setError(
        "Preview gambar masih lokal karena upload belum berhasil. Coba unggah ulang sebelum menyimpan armada.",
      );
      return;
    }

    const payload = {
      ...vehicleForm,
      capacity: Number(vehicleForm.capacity),
      pricePerDay: Number(vehicleForm.pricePerDay || 0),
      pricePerSeat: Number(vehicleForm.pricePerSeat || 0),
    };

    try {
      await request(
        editingId ? `/owner/vehicles/${editingId}` : "/owner/vehicles",
        {
          token,
          method: editingId ? "PUT" : "POST",
          body: JSON.stringify(payload),
        },
      );

      setVehicleForm(emptyVehicle);
      setImagePreview("");
      setEditingId("");

      await loadRole();
      await loadPublic();

      setNotice(
        editingId ? "Data armada diperbarui." : "Armada berhasil ditambahkan.",
      );
    } catch (e) {
      setError(e.message);
    }
  }

  function editVehicle(v) {
    setEditingId(v._id);

    setVehicleForm({
      name: v.name,
      category: v.category,
      plateNumber: v.plateNumber,
      capacity: v.capacity,
      pricePerDay: v.pricePerDay ?? 0,
      pricePerSeat: v.pricePerSeat ?? 0,
      description: v.description || "",
      imageUrl: v.imageUrl || "",
    });

    setImagePreview(v.imageUrl || "");

    document
      .getElementById("fleet-manager")
      ?.scrollIntoView({ behavior: "smooth" });
  }

  async function deleteVehicle(v) {
    if (
      !window.confirm(
        `Nonaktifkan armada "${v.name}"? Data pesanan lama tetap tersimpan.`,
      )
    ) {
      return;
    }

    try {
      await request(`/owner/vehicles/${v._id}`, {
        token,
        method: "DELETE",
      });

      await loadRole();
      await loadPublic();

      setNotice("Armada dinonaktifkan.");
    } catch (e) {
      setError(e.message);
    }
  }

  async function addDriver(e) {
    e.preventDefault();

    try {
      await request("/owner/drivers", {
        token,
        method: "POST",
        body: JSON.stringify(driverForm),
      });

      setDriverForm({
        name: "",
        email: "",
        password: "",
        phone: "",
      });

      await loadRole();
      setNotice("Akun sopir berhasil dibuat.");
    } catch (e) {
      setError(e.message);
    }
  }

  async function ownerAction(id, payload) {
    try {
      await request(`/owner/bookings/${id}`, {
        token,
        method: "PATCH",
        body: JSON.stringify(payload),
      });

      await loadRole();
      setNotice("Data pesanan diperbarui.");
    } catch (e) {
      setError(e.message);
    }
  }

  const selectedVehicle = vehicles.find((v) => v._id === form.vehicleId);

  const estimate = useMemo(() => {
    if (!selectedVehicle || !form.startDate || !form.endDate) {
      return 0;
    }

    if (form.serviceType === "travel") {
      return (
        Number(selectedVehicle.pricePerSeat || 0) * Number(form.seats || 0)
      );
    }

    const days = Math.max(
      1,
      Math.floor(
        (new Date(form.endDate) - new Date(form.startDate)) / 86400000,
      ) + 1,
    );

    return Number(selectedVehicle.pricePerDay || 0) * days;
  }, [
    selectedVehicle,
    form.serviceType,
    form.startDate,
    form.endDate,
    form.seats,
  ]);

  return (
    <>
      <header>
        <a className="brand" href="#" onClick={() => setPage("home")}>
          <img
            className="brand-logo"
            src="/jawil-jundil-logo.png"
            alt="JAWIL JUNDIL Tour & Travel"
          />
        </a>

        <nav>
          <a href="#home">Beranda</a>
          <a href="#armada">Armada</a>
          <a href="#booking">Pesan</a>
          <a href="#about">Tentang</a>
        </nav>

        <div className="head-actions">
          {user ? (
            <>
              <button
                className="outline"
                onClick={() =>
                  document
                    .getElementById(
                      user.role === "owner"
                        ? "owner-dashboard"
                        : user.role === "driver"
                          ? "driver-dashboard"
                          : "customer-account",
                    )
                    ?.scrollIntoView({ behavior: "smooth" })
                }
              >
                {user.name.split(" ")[0]} · {user.role}
              </button>

              <button className="icon-btn" onClick={logout} title="Keluar">
                <LogOut size={18} />
              </button>
            </>
          ) : (
            <>
              <button className="outline" onClick={() => setModal("login")}>
                <LogIn size={16} /> Masuk
              </button>

              <button className="primary" onClick={() => setModal("register")}>
                Daftar
              </button>
            </>
          )}
        </div>

        <button className="menu">
          <Menu />
        </button>
      </header>

      <main id="home">
        <section className="hero">
          <div>
            <span className="eyebrow">TRAVEL & RENTAL KENDARAAN</span>

            <h1>
              Perjalanan nyaman,
              <br />
              <em>tujuan sesuai keinginan.</em>
            </h1>

            <p>
              Rental kendaraan beserta sopir atau travel per kursi untuk
              perjalanan pribadi, keluarga, dan rombongan.
            </p>

            <a className="primary" href="#booking">
              Rencanakan perjalanan <ArrowRight size={17} />
            </a>

            <div className="hero-points">
              <span>
                <ShieldCheck /> Armada terkelola
              </span>
              <span>
                <CalendarDays /> Jadwal terintegrasi
              </span>
            </div>
          </div>

          <div className="hero-visual">
            <div className="orb"></div>
            <div className="road"></div>

            <div className="car">
              <CarFront />
            </div>

            <div className="bus">
              <BusFront />
            </div>

            <b>JAWIL JUNDIL</b>
          </div>
        </section>

        <section className="section" id="armada">
          <div className="section-title">
            <span className="eyebrow">PILIH ARMADA</span>
            <h2>Temukan kendaraan yang tepat</h2>

            <p>
              Foto, kapasitas, dan harga mengikuti data armada yang dikelola
              owner.
            </p>
          </div>

          <div className="fleet">
            {vehicles.filter((v) => v.active !== false).length ? (
              vehicles
                .filter((v) => v.active !== false)
                .map((v) => (
                  <article className="vehicle" key={v._id}>
                    <div className="vehicle-pic">
                      {v.imageUrl ? (
                        <img src={v.imageUrl} alt={v.name} />
                      ) : v.category === "Bus" ||
                        v.category.includes("Minibus") ? (
                        <BusFront />
                      ) : (
                        <CarFront />
                      )}
                    </div>

                    <span className="pill">{v.category}</span>
                    <h3>{v.name}</h3>

                    <p>
                      {v.capacity} penumpang · {v.plateNumber}
                    </p>

                    <p className="vehicle-description">
                      {v.description ||
                        "Informasi kendaraan belum ditambahkan."}
                    </p>

                    <strong>
                      {v.pricePerDay
                        ? money(v.pricePerDay) + "/hari"
                        : v.pricePerSeat
                          ? money(v.pricePerSeat) + "/kursi"
                          : "Harga dikonfirmasi owner"}
                    </strong>

                    <button
                      className="small-btn"
                      onClick={() => {
                        setForm((f) => ({
                          ...f,
                          vehicleId: v._id,
                        }));

                        document
                          .getElementById("booking")
                          ?.scrollIntoView({ behavior: "smooth" });
                      }}
                    >
                      Pilih armada
                    </button>
                  </article>
                ))
            ) : (
              <div className="empty">
                Armada belum tersedia. Silakan hubungi owner untuk informasi
                kendaraan.
              </div>
            )}
          </div>
        </section>

        <section className="booking-section" id="booking">
          <div>
            <span className="eyebrow">PEMESANAN</span>

            <h2>Mulai rencanakan perjalanan</h2>
            <p>
              Isi data perjalanan dengan benar. Permintaan akan disimpan, lalu
              detailnya dikirim ke WhatsApp owner untuk konfirmasi.
            </p>

            <div className="service-choice">
              <button
                type="button"
                className={form.serviceType === "rental" ? "selected" : ""}
                onClick={() => update("serviceType", "rental")}
              >
                <CarFront /> Sewa kendaraan
              </button>

              <button
                type="button"
                className={form.serviceType === "travel" ? "selected" : ""}
                onClick={() => update("serviceType", "travel")}
              >
                <Users /> Travel per kursi
              </button>
            </div>
          </div>

          <form className="booking-form" onSubmit={book}>
            <div className="form-grid">
              <label>
                Jenis armada
                <select
                  required
                  value={form.vehicleId}
                  onChange={(e) => update("vehicleId", e.target.value)}
                >
                  <option value="">Pilih armada</option>
                  {vehicles
                    .filter((v) => v.active !== false)
                    .map((v) => (
                      <option value={v._id} key={v._id}>
                        {v.name} — {v.category}
                      </option>
                    ))}
                </select>
              </label>

              <label>
                Jumlah penumpang
                <input
                  type="number"
                  min="1"
                  max={selectedVehicle?.capacity || 99}
                  required
                  value={form.passengerCount}
                  onChange={(e) =>
                    update("passengerCount", Number(e.target.value))
                  }
                />
              </label>

              <label>
                Tanggal mulai
                <input
                  type="date"
                  min={today}
                  required
                  value={form.startDate}
                  onChange={(e) => update("startDate", e.target.value)}
                />
              </label>

              <label>
                Tanggal selesai
                <input
                  type="date"
                  min={form.startDate || today}
                  required
                  value={form.endDate}
                  onChange={(e) => update("endDate", e.target.value)}
                />
              </label>

              <label>
                Penjemputan
                <input
                  required
                  maxLength="180"
                  placeholder="Kota/alamat penjemputan"
                  value={form.pickup}
                  onChange={(e) => update("pickup", e.target.value)}
                />
              </label>

              <label>
                Tujuan
                <input
                  required
                  maxLength="180"
                  placeholder="Kota/alamat tujuan"
                  value={form.destination}
                  onChange={(e) => update("destination", e.target.value)}
                />
              </label>

              <label>
                Nomor WhatsApp aktif
                <input
                  required
                  type="tel"
                  maxLength="24"
                  placeholder="Contoh: 081234567890"
                  value={form.contactPhone}
                  onChange={(e) => update("contactPhone", e.target.value)}
                />
              </label>

              {form.serviceType === "travel" && (
                <label>
                  Jumlah kursi
                  <input
                    type="number"
                    min="1"
                    max={selectedVehicle?.capacity || 99}
                    required
                    value={form.seats}
                    onChange={(e) => update("seats", Number(e.target.value))}
                  />
                </label>
              )}
            </div>

            <div className="payment-note">
              <b>
                <MessageCircle size={17} /> Pembayaran & konfirmasi melalui
                WhatsApp
              </b>

              <span>
                Belum ada pembayaran otomatis. Owner akan menghubungi Anda untuk
                mengonfirmasi ketersediaan, harga final, metode pembayaran, dan
                bukti pembayaran bila diperlukan.
              </span>

              {estimate > 0 && (
                <strong>Estimasi biaya: {money(estimate)}</strong>
              )}
            </div>

            <label>
              Catatan
              <textarea
                rows="2"
                maxLength="1000"
                value={form.customerNote}
                onChange={(e) => update("customerNote", e.target.value)}
                placeholder="Catatan tambahan (opsional)"
              />
            </label>

            <button className="primary full">
              Simpan pesanan & kirim ke WhatsApp <MessageCircle size={17} />
            </button>

            <small>
              Pesanan akan tersimpan di sistem dengan status menunggu konfirmasi
              owner.
            </small>
          </form>
        </section>

        <section className="section calendar-info">
          <div className="section-title">
            <span className="eyebrow">KALENDER ARMADA</span>
            <h2>Jadwal lebih tertata</h2>
            <p>
              Jadwal armada divalidasi kembali oleh server saat pesanan dikirim.
              Data pribadi pelanggan tidak ditampilkan pada kalender publik.
            </p>
          </div>

          <div className="calendar-card">
            <CalendarDays size={34} />
            <div>
              <b>Cek ketersediaan sebelum memesan</b>
              <p>
                Owner akan memeriksa jadwal dan mengonfirmasi pemesanan melalui
                WhatsApp.
              </p>
            </div>
          </div>
        </section>

        <section className="section about" id="about">
          <span className="eyebrow">TENTANG KAMI</span>
          <h2>Jawil Jundil, teman perjalanan Anda.</h2>
          <p>
            Layanan transportasi dengan pilihan rental kendaraan beserta sopir
            dan travel per kursi. Pemesanan, penjadwalan, dan pengelolaan armada
            dalam satu sistem.
          </p>
        </section>

        {user?.role === "customer" && (
          <section className="section account" id="customer-account">
            <div className="section-title">
              <span className="eyebrow">AKUN PELANGGAN</span>
              <h2>Riwayat pemesanan</h2>
            </div>
            <BookingList bookings={bookings} />
          </section>
        )}

        {user?.role === "owner" && (
          <section className="section dashboard" id="owner-dashboard">
            <span className="eyebrow">OWNER CONTROL CENTER</span>
            <h2>Dashboard Owner</h2>

            <div className="metrics">
              {[
                ["Armada", overview.vehicles],
                ["Sopir", overview.drivers],
                ["Menunggu", overview.pending],
                ["Dikonfirmasi", overview.confirmed],
                ["Nilai pesanan", money(overview.revenue)],
              ].map((x) => (
                <div className="metric" key={x[0]}>
                  <small>{x[0]}</small>
                  <b>{x[1] ?? 0}</b>
                </div>
              ))}
            </div>

            <div id="fleet-manager">
              <h3>{editingId ? "Edit data armada" : "Kelola armada"}</h3>

              <div className="fleet-help">
                <button
                  type="button"
                  className="help-toggle"
                  onClick={() => setFleetHelp((v) => !v)}
                >
                  <Info size={17} /> Apa yang harus diisi pada formulir ini?{" "}
                  <span>{fleetHelp ? "−" : "+"}</span>
                </button>

                {fleetHelp && (
                  <div className="help-content">
                    <p>
                      <b>Nama kendaraan:</b> nama panggilan/jenis kendaraan,
                      misalnya Avanza Veloz atau Hiace Premio.
                    </p>
                    <p>
                      <b>Kategori:</b> pilih kelas armada Mobil, Minibus Short,
                      Minibus Long, atau Bus.
                    </p>
                    <p>
                      <b>Nomor polisi:</b> nomor registrasi kendaraan. Data ini
                      untuk identifikasi internal.
                    </p>
                    <p>
                      <b>Kapasitas:</b> jumlah maksimum penumpang sesuai
                      ketentuan kendaraan, tidak termasuk sopir.
                    </p>
                    <p>
                      <b>Harga per hari:</b> tarif sewa satu kendaraan untuk
                      satu hari. Isi 0 bila tidak digunakan.
                    </p>
                    <p>
                      <b>Harga per kursi:</b> tarif satu kursi untuk layanan
                      travel. Isi 0 bila tidak digunakan.
                    </p>
                    <p>
                      <b>Deskripsi:</b> fasilitas atau informasi yang ingin
                      dilihat calon pelanggan. Foto kendaraan bersifat opsional.
                    </p>
                  </div>
                )}
              </div>

              <form className="vehicle-form" onSubmit={saveVehicle}>
                <label>
                  Nama kendaraan
                  <input
                    required
                    maxLength="100"
                    placeholder="Contoh: Toyota Hiace Premio"
                    value={vehicleForm.name}
                    onChange={(e) =>
                      setVehicleForm({
                        ...vehicleForm,
                        name: e.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  Kategori
                  <select
                    value={vehicleForm.category}
                    onChange={(e) =>
                      setVehicleForm({
                        ...vehicleForm,
                        category: e.target.value,
                      })
                    }
                  >
                    {["Mobil", "Minibus Short", "Minibus Long", "Bus"].map(
                      (x) => (
                        <option key={x}>{x}</option>
                      ),
                    )}
                  </select>
                </label>

                <label>
                  Nomor polisi
                  <input
                    required
                    maxLength="20"
                    placeholder="Contoh: AB 1234 CD"
                    value={vehicleForm.plateNumber}
                    onChange={(e) =>
                      setVehicleForm({
                        ...vehicleForm,
                        plateNumber: e.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  Kapasitas penumpang
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={vehicleForm.capacity}
                    onChange={(e) =>
                      setVehicleForm({
                        ...vehicleForm,
                        capacity: e.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  Harga sewa per hari (Rp)
                  <input
                    type="number"
                    min="0"
                    required
                    placeholder="Contoh: 750000"
                    value={vehicleForm.pricePerDay}
                    onChange={(e) =>
                      setVehicleForm({
                        ...vehicleForm,
                        pricePerDay: e.target.value,
                      })
                    }
                  />
                  <small>Tarif satu kendaraan untuk satu hari.</small>
                </label>

                <label>
                  Harga travel per kursi (Rp)
                  <input
                    type="number"
                    min="0"
                    required
                    placeholder="Contoh: 150000"
                    value={vehicleForm.pricePerSeat}
                    onChange={(e) =>
                      setVehicleForm({
                        ...vehicleForm,
                        pricePerSeat: e.target.value,
                      })
                    }
                  />
                  <small>Tarif satu penumpang untuk satu kursi.</small>
                </label>

                <label className="vehicle-description">
                  Deskripsi / fasilitas
                  <textarea
                    rows="3"
                    maxLength="1000"
                    placeholder="Contoh: AC, reclining seat, bagasi..."
                    value={vehicleForm.description}
                    onChange={(e) =>
                      setVehicleForm({
                        ...vehicleForm,
                        description: e.target.value,
                      })
                    }
                  />
                </label>

                <div className="image-upload-field">
                  <b>Foto kendaraan (opsional)</b>

                  {(imagePreview || vehicleForm.imageUrl) && (
                    <div style={{ margin: "12px 0" }}>
                      <img
                        className="vehicle-image-preview"
                        src={imagePreview || vehicleForm.imageUrl}
                        alt="Preview kendaraan"
                        style={{
                          display: "block",
                          width: "100%",
                          maxWidth: "420px",
                          height: "220px",
                          objectFit: "contain",
                          background: "#f2f4f2",
                          border: "1px solid #dce3dc",
                          borderRadius: "12px",
                        }}
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                          setError(
                            "Gambar tidak dapat dimuat. Periksa apakah akses publik Cloudflare R2 sudah aktif.",
                          );
                        }}
                      />

                      <small>
                        {imagePreview.startsWith("blob:")
                          ? "Preview lokal — menunggu upload berhasil."
                          : "Preview gambar armada."}
                      </small>
                    </div>
                  )}

                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) uploadImage(file);
                      e.target.value = "";
                    }}
                    disabled={uploading}
                  />

                  <small>
                    {uploading
                      ? "Mengunggah foto ke Cloudflare R2..."
                      : "Format JPG, PNG, WebP. Maksimal 8 MB. Foto dikirim melalui backend ke Cloudflare R2."}
                  </small>

                  {(vehicleForm.imageUrl || imagePreview) && (
                    <button
                      type="button"
                      className="small-btn danger-btn"
                      onClick={() => {
                        setVehicleForm((f) => ({
                          ...f,
                          imageUrl: "",
                        }));
                        setImagePreview("");
                      }}
                    >
                      Hapus foto dari data armada
                    </button>
                  )}
                </div>

                <div className="vehicle-form-actions">
                  <button className="primary" disabled={uploading}>
                    {editingId ? <Save size={16} /> : <Plus size={16} />}{" "}
                    {editingId ? "Simpan perubahan" : "Tambah armada"}
                  </button>

                  {editingId && (
                    <button
                      type="button"
                      className="outline"
                      onClick={() => {
                        setEditingId("");
                        setVehicleForm(emptyVehicle);
                        setImagePreview("");
                      }}
                    >
                      <X size={16} /> Batal edit
                    </button>
                  )}
                </div>
              </form>

              <h3>Daftar armada tersimpan</h3>

              <div className="fleet-admin-list">
                {vehicles.map((v) => (
                  <article className="fleet-admin-item" key={v._id}>
                    <div className="fleet-admin-image">
                      {v.imageUrl ? (
                        <img src={v.imageUrl} alt={v.name} />
                      ) : (
                        <CarFront />
                      )}
                    </div>

                    <div className="fleet-admin-info">
                      <b>{v.name}</b>
                      <span>
                        {v.category} · {v.plateNumber} · {v.capacity} penumpang
                      </span>
                      <span>
                        Sewa: {money(v.pricePerDay)}/hari · Travel:{" "}
                        {money(v.pricePerSeat)}/kursi
                      </span>
                      <span
                        className={
                          v.active === false ? "inactive-text" : "active-text"
                        }
                      >
                        {v.active === false ? "Nonaktif" : "Aktif"}
                      </span>
                    </div>

                    <div className="fleet-admin-actions">
                      <button
                        type="button"
                        className="small-btn"
                        onClick={() => editVehicle(v)}
                      >
                        <Edit3 size={14} /> Edit
                      </button>

                      <button
                        type="button"
                        className="small-btn danger-btn"
                        onClick={() => deleteVehicle(v)}
                      >
                        <Trash2 size={14} /> Nonaktifkan
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>

            <h3>Tambah akun sopir</h3>

            <form className="inline-form" onSubmit={addDriver}>
              <input
                required
                placeholder="Nama sopir"
                value={driverForm.name}
                onChange={(e) =>
                  setDriverForm({
                    ...driverForm,
                    name: e.target.value,
                  })
                }
              />

              <input
                required
                type="email"
                placeholder="Email"
                value={driverForm.email}
                onChange={(e) =>
                  setDriverForm({
                    ...driverForm,
                    email: e.target.value,
                  })
                }
              />

              <input
                required
                type="password"
                minLength="8"
                placeholder="Password min. 8 karakter"
                value={driverForm.password}
                onChange={(e) =>
                  setDriverForm({
                    ...driverForm,
                    password: e.target.value,
                  })
                }
              />

              <input
                placeholder="Nomor telepon"
                value={driverForm.phone}
                onChange={(e) =>
                  setDriverForm({
                    ...driverForm,
                    phone: e.target.value,
                  })
                }
              />

              <button className="primary">
                <Plus size={16} /> Buat akun sopir
              </button>
            </form>

            <h3>Daftar pemesanan pelanggan</h3>

            <OwnerBookings
              bookings={bookings}
              drivers={drivers}
              onAction={ownerAction}
            />
          </section>
        )}

        {user?.role === "driver" && (
          <section className="section dashboard" id="driver-dashboard">
            <span className="eyebrow">DASHBOARD SOPIR</span>
            <h2>Jadwal tugas saya</h2>

            <DriverTrips
              bookings={bookings}
              onComplete={(id) =>
                request(`/driver/trips/${id}/status`, {
                  token,
                  method: "PATCH",
                  body: JSON.stringify({ status: "completed" }),
                })
                  .then(loadRole)
                  .catch((e) => setError(e.message))
              }
            />
          </section>
        )}
      </main>

      <footer>
  <div className="brand inverse">
    <img
      className="brand-logo footer-logo"
      src="/jawil-jundil-logo.png"
      alt="JAWIL JUNDIL Tour & Travel"
    />
  </div>

  <p>Travel & rental kendaraan untuk perjalanan Anda.</p>
  <small>© 2026 Jawil Jundil. All rights reserved.</small>
</footer>

      {modal && (
        <div className="modal-backdrop" onClick={() => setModal("")}>
          <form
            className="modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={authSubmit}
          >
            <button
              type="button"
              className="close"
              onClick={() => setModal("")}
            >
              ×
            </button>

            <span className="eyebrow">JAWIL JUNDIL ACCOUNT</span>

            <h2>
              {modal === "register" ? "Buat akun pelanggan" : "Masuk akun"}
            </h2>

            {modal === "register" && (
              <label>
                Nama lengkap
                <input
                  required
                  value={authForm.name}
                  onChange={(e) =>
                    setAuthForm({
                      ...authForm,
                      name: e.target.value,
                    })
                  }
                />
              </label>
            )}

            <label>
              Email
              <input
                required
                type="email"
                value={authForm.email}
                onChange={(e) =>
                  setAuthForm({
                    ...authForm,
                    email: e.target.value,
                  })
                }
              />
            </label>

            {modal === "register" && (
              <label>
                Nomor telepon
                <input
                  value={authForm.phone}
                  onChange={(e) =>
                    setAuthForm({
                      ...authForm,
                      phone: e.target.value,
                    })
                  }
                />
              </label>
            )}

            <label>
              Password
              <input
                required
                minLength="8"
                type="password"
                value={authForm.password}
                onChange={(e) =>
                  setAuthForm({
                    ...authForm,
                    password: e.target.value,
                  })
                }
              />
            </label>

            <button className="primary full">
              {modal === "register" ? "Daftar" : "Masuk"}
            </button>

            <p>
              {modal === "register" ? "Sudah punya akun?" : "Belum punya akun?"}{" "}
              <a
                onClick={() => {
                  setModal(modal === "register" ? "login" : "register");
                  setError("");
                }}
              >
                {modal === "register" ? "Masuk" : "Daftar"}
              </a>
            </p>
          </form>
        </div>
      )}

      {(error || notice) && (
        <div
          className={`toast ${error ? "bad" : ""}`}
          onClick={() => {
            setError("");
            setNotice("");
          }}
        >
          {error || notice} <b>×</b>
        </div>
      )}
    </>
  );
}

function BookingList({ bookings }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Kode</th>
            <th>Layanan</th>
            <th>Armada</th>
            <th>Tanggal</th>
            <th>Status</th>
            <th>Info</th>
          </tr>
        </thead>

        <tbody>
          {bookings.map((b) => (
            <tr key={b._id}>
              <td>{b.code}</td>
              <td>{b.serviceType === "rental" ? "Rental" : "Travel"}</td>
              <td>{b.vehicle?.name}</td>
              <td>
                {new Date(b.startDate).toLocaleDateString("id-ID")} –{" "}
                {new Date(b.endDate).toLocaleDateString("id-ID")}
              </td>
              <td>
                <span className="pill">{b.status}</span>
              </td>
              <td>
                {money(b.totalPrice)}
                <br />
                <small>Hubungi owner untuk konfirmasi pembayaran.</small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {!bookings.length && <p className="empty">Belum ada pemesanan.</p>}
    </div>
  );
}

function OwnerBookings({ bookings, drivers, onAction }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Pelanggan / Kontak / Tujuan</th>
            <th>Armada & tanggal</th>
            <th>Sopir</th>
            <th>Status pesanan</th>
            <th>Pencatatan pembayaran</th>
            <th>Total</th>
          </tr>
        </thead>

        <tbody>
          {bookings.map((b) => (
            <tr key={b._id}>
              <td>
                <b>{b.customer?.name}</b>
                <br />
                {b.contactPhone || b.customer?.phone || "-"}
                <br />
                <small>{b.customer?.email}</small>
                <br />
                {b.pickup} → {b.destination}
                <br />
                <small>Kode: {b.code}</small>
              </td>

              <td>
                {b.vehicle?.name}
                <br />
                {new Date(b.startDate).toLocaleDateString("id-ID")} –{" "}
                {new Date(b.endDate).toLocaleDateString("id-ID")}
                <br />
                <small>{b.passengerCount} penumpang</small>
              </td>

              <td>
                <select
                  value={b.driver?._id || ""}
                  onChange={(e) =>
                    onAction(b._id, { driverId: e.target.value })
                  }
                >
                  <option value="">Belum ditugaskan</option>
                  {drivers.map((d) => (
                    <option value={d._id} key={d._id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </td>

              <td>
                <select
                  value={b.status}
                  onChange={(e) => onAction(b._id, { status: e.target.value })}
                >
                  {[
                    "pending",
                    "confirmed",
                    "rejected",
                    "completed",
                    "cancelled",
                  ].map((x) => (
                    <option value={x} key={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </td>

              <td>
                <select
                  value={b.paymentStatus === "paid" ? "paid" : "unpaid"}
                  onChange={(e) =>
                    onAction(b._id, { paymentStatus: e.target.value })
                  }
                >
                  <option value="unpaid">Belum dibayar</option>
                  <option value="paid">Sudah dibayar</option>
                </select>

                <input
                  aria-label="Nominal dibayar"
                  type="number"
                  min="0"
                  max={b.totalPrice}
                  placeholder="Nominal diterima (Rp)"
                  defaultValue={b.amountPaid || 0}
                  onBlur={(e) => {
                    if (Number(e.target.value) !== Number(b.amountPaid || 0)) {
                      onAction(b._id, {
                        amountPaid: Number(e.target.value),
                      });
                    }
                  }}
                />

                <input
                  aria-label="Catatan pembayaran"
                  placeholder="Catatan / bukti transfer"
                  defaultValue={b.paymentNote || ""}
                  onBlur={(e) => {
                    if (e.target.value !== (b.paymentNote || "")) {
                      onAction(b._id, {
                        paymentNote: e.target.value,
                      });
                    }
                  }}
                />
              </td>

              <td>{money(b.totalPrice)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {!bookings.length && <p className="empty">Belum ada pesanan masuk.</p>}
    </div>
  );
}

function DriverTrips({ bookings, onComplete }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Tanggal</th>
            <th>Armada</th>
            <th>Rute</th>
            <th>Pelanggan</th>
            <th>Status</th>
            <th>Aksi</th>
          </tr>
        </thead>

        <tbody>
          {bookings.map((b) => (
            <tr key={b._id}>
              <td>{new Date(b.startDate).toLocaleDateString("id-ID")}</td>
              <td>{b.vehicle?.name}</td>
              <td>
                {b.pickup} → {b.destination}
              </td>
              <td>
                {b.customer?.name} · {b.customer?.phone}
              </td>
              <td>{b.status}</td>
              <td>
                {b.status === "confirmed" && (
                  <button
                    className="small-btn"
                    onClick={() => onComplete(b._id)}
                  >
                    Selesaikan
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {!bookings.length && <p className="empty">Belum ada penugasan.</p>}
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
