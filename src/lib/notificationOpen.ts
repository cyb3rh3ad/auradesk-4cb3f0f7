import { OPEN_MESSAGE, notificationPath, pathFromOpenHash, type NotificationData } from './notificationRoutes';

/** Shows the screen a tapped notification belongs to. */
export function openNotification(data: NotificationData, action?: string | null) {
  window.location.hash = notificationPath(data, action);
}

/** Run before the app renders: handles a notification that opened the app or reaches it while open. */
export function startNotificationOpens() {
  const path = pathFromOpenHash(window.location.hash);
  if (path) window.history.replaceState(null, '', `#${path}`);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === OPEN_MESSAGE) openNotification(event.data.data, event.data.action);
    });
  }
}
