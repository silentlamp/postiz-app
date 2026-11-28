'use client';

export const Logo = () => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="48"
      height="48"
      viewBox="0 0 1024 1024"
      className="mt-[8px] min-w-[48px] min-h-[48px]"
    >
      <defs>
        <linearGradient id="mirai-mark" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#6E5CFF" />
          <stop offset="1" stopColor="#2B1F8F" />
        </linearGradient>
      </defs>
      <rect width="1024" height="1024" rx="224" fill="url(#mirai-mark)" />
      <path
        d="M232 720V320l280 270 280-270v400"
        fill="none"
        stroke="#fff"
        strokeWidth="104"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="512" cy="292" r="66" fill="#FFD166" />
    </svg>
  );
};
