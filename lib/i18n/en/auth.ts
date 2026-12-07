/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

/** English: Two-step sign-in (/mfa) and the new-password page. Dutch is in ../nl/auth.ts with the same keys. */
const en = {
  mfa: {
    eyebrow: "TEAM CARGO · TWO-STEP SIGN-IN",
    checkingAccount: "Checking your account…",
    errTitle: "Something went wrong",
    tryAgain: "Try again",
    deniedTitle: "No access",
    deniedBody:
      "This account is not on the Team Cargo team list. Ask someone with full access to add your email address in Settings, then sign in again.",
    enrollTitle: "Set up your authenticator app",
    verifyTitle: "Enter your code",
    step1: "Open an authenticator app on your phone (Google Authenticator, Microsoft Authenticator, 1Password…).",
    step2: "Scan this code, or type the key below into the app.",
    step3: "Enter the 6-digit code the app shows.",
    qrAlt: "QR code to add Team Cargo to your authenticator app",
    setupKey: "Setup key",
    copy: "Copy",
    copied: "Copied",
    verifyLead: "Open your authenticator app and enter the 6-digit code for Team Cargo.",
    codeLabel: "6-digit code",
    codePlaceholder: "123 456",
    checking: "Checking…",
    turnOn: "Turn on two-step sign-in",
    continue: "Continue",
    clockHint: "Codes are based on your phone’s clock: make sure it sets the time automatically.",
    startOver: "Start over with a new QR code",
    lostButton: "Lost your authenticator?",
    lostTitle: "Reset your authenticator",
    lostBody:
      "Removed the code from your authenticator app, or lost your phone? Ask for a reset. Someone with full access removes your old authenticator; then sign in again and scan a new QR code.",
    askReset: "Ask for a reset",
    cancel: "Cancel",
    asking: "Asking…",
    askedTitle: "Reset asked",
    askedBody:
      "Everyone with full access sees your request. Once they reset it, sign in again and you can link a new authenticator. To speed it up, let one of them know.",
    errAsk: "Could not send the request. Try again.",
    signOut: "Sign out",
    errCheck: "Could not check your account. Try again in a moment.",
    errSetup: "Could not start the setup.",
    errTimeout: "This is taking too long. Check your connection and try again.",
    errCode: "Enter the 6-digit code from your authenticator app.",
    errEnrollCode:
      "That code doesn’t match this QR code. If Team Cargo shows up more than once in your app, delete every Team Cargo entry, scan the QR code above again and enter the code of the new entry.",
    errVerifyCode: "That code didn’t work. Codes change every 30 seconds: enter the one your app shows now.",
  },
  reset: {
    eyebrow: "TEAM CARGO",
    title: "Choose a new password",
    newPassword: "New password",
    repeat: "Repeat new password",
    errLength: "Use at least 8 characters.",
    errMatch: "The two passwords don’t match.",
    errExpired: "This reset link has expired. Request a new one from the sign-in page.",
    saving: "Saving…",
    save: "Save password",
    back: "Back to sign in",
  },
};

export default en;
