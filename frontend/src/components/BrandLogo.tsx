interface BrandLogoProps {
  size?: number;
  className?: string;
}

export function BrandLogo({ size = 30, className = '' }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="PDF Studio Logo"
    >
      <rect
        width="32"
        height="32"
        rx="9"
        className="fill-[#1C1D20] dark:fill-white"
      />
      <rect
        x="7.5"
        y="6.5"
        width="13.5"
        height="17"
        rx="2.5"
        className="fill-neutral-500 dark:fill-neutral-300"
      />
      <path
        d="M12.5 9.5H19.5L24.5 14.5V24C24.5 24.828 23.828 25.5 23 25.5H12.5C11.672 25.5 11 24.828 11 24V11C11 10.172 11.672 9.5 12.5 9.5Z"
        className="fill-white dark:fill-[#14161B]"
      />
      <path
        d="M19.5 9.5V14.5H24.5L19.5 9.5Z"
        className="fill-[#E5E1D3] dark:fill-neutral-600"
      />
      <path
        d="M14.5 18H21M14.5 21.2H18.5"
        className="stroke-[#1C1D20] dark:stroke-white"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
