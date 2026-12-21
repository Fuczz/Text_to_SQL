const TIME = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });

export const timeText = (iso: string) => TIME.format(new Date(iso));
