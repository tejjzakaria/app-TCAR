/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: The sign-in page. Dutch is in ../nl/signin.ts with the same keys. */
const en = {
  portal: "MANAGEMENT PORTAL",
  eyebrow: "1 TEAM · 1 MISSION · AMSTERDAM",
  line1: "One team.",
  line2: "One mission.",
  sub: "Drivers, placements and paperwork for every route out of Poortland, together in one system.",
  stat1: "drivers placed",
  stat2: "years active",
  stat3: "reachable",
  kicker: "SIGN IN",
  title: "Welcome back",
  lead: "Sign in to keep Team Cargo moving.",
  email: "Work email",
  password: "Password",
  show: "Show password",
  hide: "Hide password",
  caps: "Caps Lock is on",
  remember: "Keep me signed in",
  forgot: "Forgot password?",
  signin: "Sign in",
  signing: "Signing in…",
  or: "OR",
  passkey: "Passkey",
  link: "Email link",
  help: "Trouble signing in?",
  wa: "WhatsApp us",
  errEmail: "Enter a valid email address.",
  errPw: "Enter your password.",
  doneTitle: "You’re in",
  doneSub: "Opening your dashboard…",
  back: "Back to sign in",
  partners: "PARTNERS",
  langLabel: "Language",
  toDark: "Switch to dark mode",
  toLight: "Switch to light mode",
  sent: (e: string) => `If an account exists for ${e}, a sign-in link is on its way.`,
  reset: (e: string) => `If an account exists for ${e}, we sent reset instructions.`,
  pk: "Passkeys aren’t set up for Team Cargo yet. Use your password or an email link.",
  bad: "That email and password don’t match. Try again or use an email link.",
  failed: "Something went wrong. Check your connection and try again.",
  setup: "Supabase isn’t connected yet. Add the project URL and key to .env.local.",
  linkErr: "That link has expired or was already used. Request a new one.",
  ended: "Your session ended, for example because you signed out in another window. Sign in again.",
  site: "Team Cargo website",
};

export default en;
