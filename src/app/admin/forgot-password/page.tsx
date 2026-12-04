import ForgotPasswordForm from "@/components/ForgotPasswordForm";

export default function AdminForgotPasswordPage() {
  return (
    <ForgotPasswordForm
      title="Reset Admin Password"
      subtitle="Enter your admin email to receive a 6-digit SMS verification code on your configured admin recovery phone."
      emailLabel="Admin Email"
      emailPlaceholder="admin@mashahub.com"
      minPasswordLength={8}
      forgotEndpoint="/api/admin/forgot-password"
      resetEndpoint="/api/admin/reset-password"
      backHref="/admin/login"
      backLabel="← Back to Admin Sign In"
      darkAccent
    />
  );
}
