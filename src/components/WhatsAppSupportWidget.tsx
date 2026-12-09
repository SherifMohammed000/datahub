import { buildWhatsAppSupportUrl, normalizeSupportPhone } from "@/lib/support";

export function WhatsAppIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5.016l-1.406 5.141 5.266-1.375c1.469.797 3.109 1.219 4.766 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.516.078-1.172.109-1.891-.125-.438-.141-1-.328-1.719-.641-3.016-1.297-4.984-4.344-5.141-4.547-.141-.203-1.219-1.625-1.219-3.094 0-1.469.766-2.188 1.047-2.484.266-.297.594-.375.797-.375.203 0 .391 0 .563.016.188.016.438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.016.547-.094.203-.156.328-.297.5-.156.172-.313.391-.453.516-.156.156-.313.328-.141.641.188.297.813 1.344 1.75 2.172 1.203 1.078 2.203 1.406 2.516 1.563.297.156.484.125.656-.078.188-.203.766-.891.969-1.203.203-.297.406-.25.688-.156.281.094 1.781.844 2.094 1 .297.156.5.219.578.344.078.125.078.734-.172 1.438z" />
    </svg>
  );
}

export default function WhatsAppSupportWidget() {
  const { display } = normalizeSupportPhone();
  const waHref = buildWhatsAppSupportUrl();

  return (
    <a
      href={waHref}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Chat with Customer Support on WhatsApp (${display})`}
      className="fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-20 inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-extrabold shadow-lg shadow-emerald-600/30 transition-all"
    >
      <WhatsAppIcon className="w-4 h-4 shrink-0" />
      <span className="hidden sm:inline">WhatsApp Support</span>
      <span className="sm:hidden">Support</span>
    </a>
  );
}
