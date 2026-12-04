-- Armazena apenas a tarifa configurável. Não cria cobranças nem altera reservas.
ALTER TABLE `SalonSettings` ADD COLUMN `appointmentBookingDepositPercent` INTEGER NOT NULL DEFAULT 50;
