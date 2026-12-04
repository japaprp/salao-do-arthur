ALTER TABLE `SalonSettings`
  ADD COLUMN `appointmentLateCancellationMinutes` INTEGER NOT NULL DEFAULT 120,
  ADD COLUMN `individualCourseTitle` VARCHAR(191) NOT NULL DEFAULT 'Curso individual',
  ADD COLUMN `individualCourseDescription` TEXT NULL,
  ADD COLUMN `individualCoursePriceCents` INTEGER NOT NULL DEFAULT 250000,
  ADD COLUMN `individualCourseVisible` BOOLEAN NOT NULL DEFAULT true;
