ALTER TABLE "sonora"."themes" ADD COLUMN "background_image_url" text;--> statement-breakpoint
UPDATE "sonora"."themes" SET "background_image_url" = '/media/public/themes/somos-raices-background.jpg' WHERE "key" = 'somos-raices';--> statement-breakpoint
ALTER TABLE "sonora"."experiences" ADD COLUMN "image_url" text;--> statement-breakpoint
UPDATE "sonora"."experiences" SET "image_url" = CASE "image_key"
  WHEN 'trips-deriva-centro-cover' THEN '/media/public/experiences/covers/trips-deriva-centro-cover.jpg'
  WHEN 'tracks-texto-maga-cover' THEN '/media/public/experiences/covers/tracks-texto-maga-cover.jpg'
  WHEN 'tracks-pajaros-chiricotes-cover' THEN '/media/public/experiences/covers/tracks-pajaros-chiricotes-cover.jpg'
  WHEN 'tracks-sr-copla-raiz-cover' THEN '/media/public/experiences/covers/tracks-sr-copla-raiz-cover.jpg'
  WHEN 'tracks-sr-conexion-y-charla-de-living-cover' THEN '/media/public/experiences/covers/tracks-sr-conexion-y-charla-de-living-cover.jpg'
  WHEN 'tracks-sr-deja-que-tu-cuerpo-cover' THEN '/media/public/experiences/covers/tracks-sr-deja-que-tu-cuerpo-cover.jpg'
  WHEN 'tracks-sr-recuerdos-de-lavanda-y-samba-para-la-sanacion-cover' THEN '/media/public/experiences/covers/tracks-sr-recuerdos-de-lavanda-y-samba-para-la-sanacion-cover.jpg'
  WHEN 'tracks-sr-ser-un-jardin-y-guitarreada-cover' THEN '/media/public/experiences/covers/tracks-sr-ser-un-jardin-y-guitarreada-cover.jpg'
  WHEN 'tracks-umepay-archivos-enraizar-cover' THEN '/media/public/experiences/covers/tracks-umepay-archivos-enraizar-cover.jpg'
  WHEN 'tracks-umepay-archivos-columna-invisible-cover' THEN '/media/public/experiences/covers/tracks-umepay-archivos-columna-invisible-cover.jpg'
  WHEN 'tracks-umepay-archivos-cuerpo-carpa-si-cover' THEN '/media/public/experiences/covers/tracks-umepay-archivos-cuerpo-carpa-si-cover.jpg'
  WHEN 'tracks-umepay-archivos-escuelita-cover' THEN '/media/public/experiences/covers/tracks-umepay-archivos-escuelita-cover.jpg'
  WHEN 'tracks-umepay-archivos-tierra-disponible-cover' THEN '/media/public/experiences/covers/tracks-umepay-archivos-tierra-disponible-cover.jpg'
  WHEN 'tracks-umepay-archivos-futbol-y-negocios-en-el-mundo-espiritual-cover' THEN '/media/public/experiences/covers/tracks-umepay-archivos-futbol-y-negocios-en-el-mundo-espiritual-cover.jpg'
  WHEN 'tracks-umepay-archivos-encuentro-con-el-chaman-cover' THEN '/media/public/experiences/covers/tracks-umepay-archivos-encuentro-con-el-chaman-cover.jpg'
  WHEN 'tracks-umepay-archivos-el-principio-cover' THEN '/media/public/experiences/covers/tracks-umepay-archivos-el-principio-cover.jpg'
  WHEN 'tracks-umepay-archivos-rio-comedor-cover' THEN '/media/public/experiences/covers/tracks-umepay-archivos-rio-comedor-cover.jpg'
  WHEN 'tracks-umepay-archivos-hacer-algo-de-verdad-cover' THEN '/media/public/experiences/covers/tracks-umepay-archivos-hacer-algo-de-verdad-cover.jpg'
  ELSE '/media/public/experiences/covers/trips-deriva-centro-cover.jpg'
END;--> statement-breakpoint
ALTER TABLE "sonora"."experiences" ALTER COLUMN "image_url" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "sonora"."experiences" DROP COLUMN "image_key";
