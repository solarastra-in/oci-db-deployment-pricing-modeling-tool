interface AppLogoProps {
  className?: string;
}

export function AppLogo({ className = 'w-10 h-10' }: AppLogoProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="OCI DB Deployment Model & Pricing Logo"
    >
      <defs>
        <linearGradient id="ociLogoBg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>
        <linearGradient id="ociLogoAccent" x1="10" y1="8" x2="38" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#0284c7" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>
        <linearGradient id="ociLogoRim" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#10b981" stopOpacity="0.45" />
        </linearGradient>
      </defs>

      {/* Outer Badge Frame */}
      <rect x="2" y="2" width="44" height="44" rx="12" fill="url(#ociLogoBg)" stroke="url(#ociLogoRim)" strokeWidth="1.5" />

      {/* Subtle Cloud Arch / Exadata Rack Canopy */}
      <path
        d="M14 14.5C14 11.7 19.4 10 24 10C28.6 10 34 11.7 34 14.5C34 17.3 28.6 19 24 19C19.4 19 14 17.3 14 14.5Z"
        fill="url(#ociLogoAccent)"
        fillOpacity="0.22"
        stroke="#38bdf8"
        strokeWidth="1.75"
      />

      {/* Database / Exadata Tier 1 */}
      <path
        d="M14 14.5V22.5C14 25.3 19.4 27 24 27C28.6 27 34 25.3 34 22.5V14.5"
        stroke="#38bdf8"
        strokeWidth="1.75"
        strokeLinecap="round"
      />

      {/* Database / Exadata Tier 2 */}
      <path
        d="M14 22.5V30.5C14 33.3 19.4 35 24 35C28.6 35 34 33.3 34 30.5V22.5"
        stroke="url(#ociLogoAccent)"
        strokeWidth="1.75"
        strokeLinecap="round"
      />

      {/* Exadata Compute & Storage Node LEDs */}
      <circle cx="19" cy="21" r="1.4" fill="#38bdf8" />
      <circle cx="24" cy="21.8" r="1.4" fill="#7dd3fc" />
      <circle cx="19" cy="29" r="1.4" fill="#34d399" />
      <circle cx="24" cy="29.8" r="1.4" fill="#10b981" />

      {/* Precision Rack Rail Accent */}
      <path
        d="M28.5 20.6H30.5M28.5 28.6H30.5"
        stroke="#e2e8f0"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.8"
      />
    </svg>
  );
}
