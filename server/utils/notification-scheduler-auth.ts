export function isAuthorizedNotificationSchedulerRequest(authorization: string | undefined, secret: string | undefined) {
  const configuredSecret = secret?.trim()
  return Boolean(configuredSecret && authorization === `Bearer ${configuredSecret}`)
}
