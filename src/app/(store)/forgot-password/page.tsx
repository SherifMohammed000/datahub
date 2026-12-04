import ForgotPasswordForm from "@/components/ForgotPasswordForm";

export default function CustomerForgotPasswordPage() {
  return (
    <ForgotPasswordForm
      title="Forgot Your Password?"
      subtitle="Enter your account email and we will send a 6-digit verification code to your registered phone number via SMS."
      emailLabel="Email Address"
      emailPlaceholder="kwame@example.com"
      minPasswordLength={6}
      forgotEndpoint="/api/auth/forgot-password"
      resetEndpoint="/api/auth/reset-password"
      backHref="/login"
      backLabel="← Back to Sign In"
    />
  );
}
