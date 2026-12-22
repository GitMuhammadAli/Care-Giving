import { Module, Global, Logger } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { AmqpConnection, RabbitMQModule } from "@golevelup/nestjs-rabbitmq";

import { EXCHANGES, QUEUES } from "./events.constants";
import { EventPublisherService } from "./publishers/event-publisher.service";

// Consumers
import { WebSocketConsumer } from "./consumers/websocket.consumer";
import { NotificationConsumer } from "./consumers/notification.consumer";
import { AuditConsumer } from "./consumers/audit.consumer";

/** True when the broker accepts a connection within 15 seconds. */
async function probeBroker(uri: string | undefined): Promise<boolean> {
  if (!uri) return false;
  const probe = new AmqpConnection({
    uri,
    connectionInitOptions: {
      wait: true,
      timeout: 15000,
      reject: true,
      skipConnectionFailedLogging: true,
    },
    connectionManagerOptions: { reconnectTimeInSeconds: 5 },
  } as ConstructorParameters<typeof AmqpConnection>[0]);
  try {
    await probe.init();
    return true;
  } catch (error) {
    new Logger("EventsModule").warn(
      `RabbitMQ unavailable, starting without it: ${(error as Error).message}`,
    );
    return false;
  } finally {
    await probe.managedConnection?.close().catch(() => undefined);
  }
}

@Global()
@Module({
  imports: [
    ConfigModule,
    RabbitMQModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        const uri = configService.get<string>("rabbitmq.url");
        const brokerUp = await probeBroker(uri);
        return {
          uri,
          // A down broker (or refused credentials) must not stop the API from
          // booting. When the probe fails, skip the boot wait and the consumers
          // (their setup never settles without a channel and would block
          // app.listen); EventPublisherService skips events while disconnected.
          connectionInitOptions: brokerUp
            ? { wait: true, timeout: 30000 }
            : { wait: false },
          registerHandlers: brokerUp,
          prefetchCount: configService.get<number>(
            "rabbitmq.prefetchCount",
            10,
          ),
          enableControllerDiscovery: true,
          exchanges: [
            {
              name: EXCHANGES.DOMAIN_EVENTS,
              type: "topic",
              options: { durable: true },
            },
            {
              name: EXCHANGES.NOTIFICATIONS,
              type: "direct",
              options: { durable: true },
            },
            {
              name: EXCHANGES.DEAD_LETTER,
              type: "direct",
              options: { durable: true },
            },
            {
              name: EXCHANGES.AUDIT,
              type: "fanout",
              options: { durable: true },
            },
          ],
          // Queues - Simple configuration compatible with existing CloudAMQP queues
          queues: [
            // WebSocket updates queue
            {
              name: QUEUES.WEBSOCKET_UPDATES,
              options: {
                durable: true,
                arguments: {
                  "x-dead-letter-exchange": EXCHANGES.DEAD_LETTER,
                  "x-dead-letter-routing-key": QUEUES.DLQ_PROCESSING,
                },
              },
            },
            // Notification queues
            {
              name: QUEUES.PUSH_NOTIFICATIONS,
              options: {
                durable: true,
                arguments: {
                  "x-dead-letter-exchange": EXCHANGES.DEAD_LETTER,
                  "x-dead-letter-routing-key": QUEUES.DLQ_NOTIFICATIONS,
                },
              },
            },
            {
              name: QUEUES.EMAIL_NOTIFICATIONS,
              options: {
                durable: true,
                arguments: {
                  "x-dead-letter-exchange": EXCHANGES.DEAD_LETTER,
                  "x-dead-letter-routing-key": QUEUES.DLQ_NOTIFICATIONS,
                },
              },
            },
            // Audit queue
            {
              name: QUEUES.AUDIT_LOG,
              options: { durable: true },
            },
            // Dead letter queues
            {
              name: QUEUES.DLQ_NOTIFICATIONS,
              options: { durable: true },
            },
            {
              name: QUEUES.DLQ_PROCESSING,
              options: { durable: true },
            },
          ],
          connectionManagerOptions: {
            reconnectTimeInSeconds: configService.get<number>(
              "rabbitmq.reconnectTimeInSeconds",
              5,
            ),
            heartbeatIntervalInSeconds: configService.get<number>(
              "rabbitmq.heartbeatIntervalInSeconds",
              30,
            ),
          },
        };
      },
    }),
  ],
  providers: [
    EventPublisherService,
    WebSocketConsumer,
    NotificationConsumer,
    AuditConsumer,
  ],
  exports: [EventPublisherService],
})
export class EventsModule {}
