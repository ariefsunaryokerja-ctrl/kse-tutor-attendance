import React from "react";

interface KseLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

export const KseLogo: React.FC<KseLogoProps> = ({ size = "md", className = "" }) => {
  const dimensionClasses = {
    sm: "h-10 w-10",
    md: "h-14 w-14",
    lg: "h-24 w-24",
  }[size];

  return (
    <img
      src="/logo-kse.jpg"
      alt="Logo Resmi Bimbel KSE - Karunia Smart Education"
      className={`${dimensionClasses} object-contain rounded-xl bg-black shrink-0 select-none ${className}`}
      draggable={false}
    />
  );
};