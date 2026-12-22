import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { EventPublisherService } from './event-publisher.service';

describe('EventPublisherService', () => {
  const make = (connected: boolean) => {
    const amqp = { connected, publish: jest.fn().mockResolvedValue(true) };
    return { amqp, svc: new EventPublisherService(amqp as unknown as AmqpConnection) };
  };

  it('skips publishing when the broker is down, so requests do not hang', async () => {
    const { amqp, svc } = make(false);
    await expect(svc.publishDirect('medication.logged' as any, { a: 1 })).resolves.toBeUndefined();
    await expect(svc.publishAuditEvent('x', { a: 1 })).resolves.toBeUndefined();
    expect(amqp.publish).not.toHaveBeenCalled();
  });

  it('publishes when connected', async () => {
    const { amqp, svc } = make(true);
    await svc.publishDirect('medication.logged' as any, { a: 1 });
    expect(amqp.publish).toHaveBeenCalledTimes(1);
  });
});
