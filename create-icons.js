// Run this script to generate icon files
const fs = require('fs');

const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#4285f4">
  <path d="M3 3h18v4H3V3zm0 6h8v4H3V9zm10 0h8v4h-8V9zM3 15h18v4H3v-4z"/>
</svg>`;

// Create different sizes
[16, 48, 128].forEach(size => {
  const canvas = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="#4285f4">
    <path d="M3 3h18v4H3V3zm0 6h8v4H3V9zm10 0h8v4h-8V9zM3 15h18v4H3v-4z"/>
  </svg>`;
  
  fs.writeFileSync(`icon${size}.svg`, canvas);
});

console.log('Icon files created. Convert SVG to PNG for production use.');
