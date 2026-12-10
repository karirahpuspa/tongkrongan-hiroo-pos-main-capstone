
import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  User as UserIcon,
  ArrowLeft,
  ArrowRight,
  Coffee,
  ChartNoAxesCombined,
  CalendarDays,
} from 'lucide-react';
import { usePos } from '../store/posStore';
import { CoffeeMachineArt } from './CoffeeMachineArt';

interface LoginScreenProps {
  role: 'cashier' | 'owner' | 'reservation';
  onBack: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  role,
  onBack,
}) => {
  const { login } = usePos();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const isCashier = role === 'cashier';
  const isOwner = role === 'owner';
  const isReservation = role === 'reservation';

  const RoleIcon = isCashier
    ? Coffee
    : isOwner
      ? ChartNoAxesCombined
      : CalendarDays;

  const roleLabel = isCashier
    ? 'Staff'
    : isOwner
      ? 'Management'
      : 'Reservasi';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsLoading(true);

    try {
      const res = await login(username, password);

      if (!res.success) {
        setErrorMsg(res.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-crema text-abeto font-poppins">

      {/* Header */}
      <header className="anim-naik px-4 pt-5 text-center">
        <p className="flex items-center justify-center gap-2 text-sm font-medium text-abeto/75">
          <span className="w-2 h-2 rounded-full bg-tomate" />
          Tongkrongan Hiroo POS
        </p>

        <h1 className="font-chancery italic text-4xl sm:text-6xl leading-tight mt-3">
          tongkrongan <span className="text-tomate">Hiroo</span>
        </h1>

        <p className="text-sm text-abeto/75">
          Kopi, Teh &amp; Camilan Hangat
        </p>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center px-5 py-8">
        <div className="grid w-full max-w-md items-center lg:max-w-[920px] lg:grid-cols-[400px_minmax(0,1fr)]">

          {/* Login Form */}
          <section className="anim-naik anim-tunda-1 relative overflow-hidden rounded-3xl bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] p-6 sm:p-7 text-crema shadow-[0_18px_32px_-12px_rgba(13,35,25,0.55),inset_0_1px_0_rgba(255,255,255,0.18)]">

            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -left-16 w-56 h-56 rounded-full bg-radial from-white/15 to-transparent to-70%"
            />

            <div className="relative flex items-start justify-between">
              <span className="rounded-full bg-linear-to-br from-white via-[#a9aeab] to-[#eef0ed] p-1 shadow-lg shadow-black/30">
                <span className="flex w-12 h-12 items-center justify-center rounded-full bg-radial-[at_35%_30%] from-[#ff8a73] via-tomate to-[#9c2112]">
                  <RoleIcon className="w-6 h-6 text-white drop-shadow" />
                </span>
              </span>

              <span className="rounded-full border border-crema/30 bg-white/10 px-3 py-1 text-[11px] font-medium">
                {roleLabel}
              </span>
            </div>

            <div className="relative mt-4 mb-5">
              <h2 className="text-xl font-bold">
                {isReservation
                  ? 'Login Reservasi'
                  : isCashier
                    ? 'Login Kasir'
                    : 'Login Owner'}
              </h2>

              <p className="mt-1 text-xs leading-relaxed text-crema/80">
                {isReservation
                  ? 'Silakan masuk menggunakan akun Kasir atau Owner untuk mengelola reservasi pelanggan.'
                  : isCashier
                    ? 'Silakan masuk menggunakan akun kasir Anda untuk mengelola pesanan dan transaksi.'
                    : 'Silakan masuk menggunakan akun owner Anda untuk mengelola operasional kedai.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="relative space-y-4">

              {/* Username */}
              <div>
                <label htmlFor="login-username" className="block text-xs font-semibold mb-1.5">
                  Username
                </label>

                <div className="relative">
                  <UserIcon className="w-4 h-4 text-abeto/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />

                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username"
                    required
                    className="w-full rounded-xl border-2 border-transparent bg-[#fffaf0] pl-10 pr-4 py-2.5 text-sm text-abeto shadow-inner placeholder:text-abeto/50 focus:border-tomate focus:outline-none"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold mb-1.5">
                  Kata Sandi
                </label>

                <div className="relative">
                  <Lock className="w-4 h-4 text-abeto/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />

                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    required
                    className="w-full rounded-xl border-2 border-transparent bg-[#fffaf0] pl-10 pr-11 py-2.5 text-sm text-abeto shadow-inner placeholder:text-abeto/50 focus:border-tomate focus:outline-none"
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-abeto/70 hover:text-abeto cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Error Message */}
              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#C93B2B] bg-[#FDECEC] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]"
                >
                  {errorMsg}
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="group flex w-full items-center justify-between rounded-full bg-linear-to-b from-[#fffaf0] to-[#e6d8bb] py-1.5 pl-5 pr-1.5 text-abeto shadow-md shadow-black/25 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span className="text-sm font-bold">
                  {isLoading ? 'Memeriksa akun...' : 'Masuk Sekarang'}
                </span>

                <span className="flex w-9 h-9 items-center justify-center rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] text-white transition-transform group-hover:translate-x-0.5">
                  <ArrowRight className="w-4 h-4" />
                </span>
              </button>

            </form>

            {/* Back Button */}
            <div className="relative mt-5 pt-4 border-t border-crema/20">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-2 text-xs font-semibold text-crema/80 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Kembali ke Pilihan Akses
              </button>
            </div>
          </section>

          <CoffeeMachineArt className="hidden lg:block w-full" />
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-abeto px-4 py-4 text-center text-xs text-crema">
                Tongkrongan Hiroo · UPNVJT
      </footer>

    </div>
  );
};
