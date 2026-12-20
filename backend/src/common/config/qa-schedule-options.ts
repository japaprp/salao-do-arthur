import type { ScheduleModuleOptions } from '@nestjs/schedule';

// This isolated build is for synthetic QA only. No automated work may dispatch
// reminders, reconcile payments, or alter order/stock state behind an HTTP test.
export const qaScheduleOptions: ScheduleModuleOptions = Object.freeze({
  cronJobs: false,
  intervals: false,
  timeouts: false,
});
