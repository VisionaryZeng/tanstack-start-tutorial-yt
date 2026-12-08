export const randomUUIDWithoutHyphen = () =>
  crypto.randomUUID().replaceAll('-', '')
