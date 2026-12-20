import { Injectable } from '@nestjs/common';
import { Cron, Interval, ScheduleModule, SchedulerRegistry, Timeout } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { qaScheduleOptions } from './qa-schedule-options';

@Injectable()
class ScheduledWorkFixture {
  @Cron('* * * * * *', { name: 'notifications' })
  notifications() {}

  @Cron('* * * * * *', { name: 'payment-reconciliation' })
  payments() {}

  @Interval('stock-job', 10)
  stock() {}

  @Timeout('one-shot', 10)
  oneShot() {}
}

describe('Arthur QA schedule safety', () => {
  it('registers no cron, interval, or timeout writers', async () => {
    const fixture = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot(qaScheduleOptions)],
      providers: [ScheduledWorkFixture],
    }).compile();
    await fixture.init();
    try {
      const jobs = fixture.get(SchedulerRegistry);
      expect([...jobs.getCronJobs().keys()]).toEqual([]);
      expect(jobs.getIntervals()).toEqual([]);
      expect(jobs.getTimeouts()).toEqual([]);
    } finally {
      await fixture.close();
    }
  });
});
