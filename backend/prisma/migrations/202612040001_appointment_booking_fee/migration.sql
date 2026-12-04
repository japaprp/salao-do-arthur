-- Armazena apenas a tarifa configurável. Não cria cobranças nem altera reservas.
ALTER TABLE `SalonSettings` ADD COLUMN `appointmentBookingFeeCents` INTEGER NOT NULL DEFAULT 2000;
