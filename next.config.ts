import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // La foto de perfil admite hasta 2 MB; el formulario multipart agrega bytes de más (la documentación pide
      // dejar margen). El resto de acciones envía unos pocos kilobytes.
      bodySizeLimit: "3mb",
    },
  },
};

export default nextConfig;
