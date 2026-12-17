import 'dotenv/config';

import app from './app';
import { connectDb } from './config/database';
import { startSubscriptionRenewalScheduler } from './modules/admin/notification-setting/notification-dispatcher.service';
import { startPermanentDeletionScheduler } from './modules/user/users/account-lifecycle.service';

const PORT = process.env.PORT || 5001;

async function start() {

  await connectDb();
  startSubscriptionRenewalScheduler();
    startPermanentDeletionScheduler();

  app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });

}
start().catch((err) => {
  console.error(
    'Failed to start server:',
    err instanceof Error ? err.message : err
  );
  process.exitCode = 1;
});
