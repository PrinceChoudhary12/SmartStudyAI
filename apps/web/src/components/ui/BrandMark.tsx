export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      className="brand-svg"
    >
      <rect width="512" height="512" rx="112" fill="#114B3E" />
      <path
        d="M116 164C116 155.163 123.163 148 132 148H216C233.673 148 248 162.327 248 180V360C236 346 218 338 196 338H132C123.163 338 116 330.837 116 322V164Z"
        fill="#F7F6F2"
      />
      <path
        d="M396 164C396 155.163 388.837 148 380 148H296C278.327 148 264 162.327 264 180V360C276 346 294 338 316 338H380C388.837 338 396 330.837 396 322V164Z"
        fill="#DCE8E3"
      />
      <path d="M298 148H348V244L323 221L298 244V148Z" fill="#8BC9B6" />
    </svg>
  );
}
