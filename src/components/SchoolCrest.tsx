import React from 'react';

interface SchoolCrestProps {
  className?: string;
  logoUrl?: string;
  schoolName?: string;
}

export const SchoolCrest: React.FC<SchoolCrestProps> = ({
  className = 'w-10 h-10',
  logoUrl,
  schoolName = 'SMP Zainul Hasan 1 Genggong',
}) => {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={`Logo ${schoolName}`}
        className={`${className} rounded-md object-contain`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label={`Logo ${schoolName}`}
    >
      <polygon
        points="50,4 90,27 90,73 50,96 10,73 10,27"
        fill="#FACC15"
        stroke="#0B6B3A"
        strokeWidth="3"
      />
      <polygon
        points="50,12 83,31 83,69 50,88 17,69 17,31"
        fill="#0B6B3A"
        stroke="#FFFFFF"
        strokeWidth="1.5"
      />
      <rect x="30" y="28" width="40" height="44" rx="4" fill="#FFFFFF" />
      <rect x="30" y="28" width="40" height="12" rx="3" fill="#064E3B" />
      <text
        x="50"
        y="36.5"
        textAnchor="middle"
        fill="#FACC15"
        fontSize="7.5"
        fontWeight="700"
        fontFamily="sans-serif"
      >
        SMP-1
      </text>
      <text
        x="50"
        y="52"
        textAnchor="middle"
        fill="#0B6B3A"
        fontSize="10"
        fontWeight="800"
        fontFamily="sans-serif"
      >
        ZAHA
      </text>
      <rect x="36" y="58" width="28" height="3" rx="1.5" fill="#0B6B3A" />
      <rect x="40" y="64" width="20" height="2.5" rx="1.2" fill="#D97706" />
    </svg>
  );
};
