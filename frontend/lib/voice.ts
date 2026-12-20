"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** Phần của Web Speech API được dùng ở đây; TypeScript chưa có sẵn kiểu này. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const recognizer = () => {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const never = () => () => undefined;

const REASON: Record<string, string> = {
  "not-allowed": "Trình duyệt chưa cho dùng micro. Mở quyền micro cho trang này rồi thử lại.",
  "service-not-allowed": "Trình duyệt này không cho dùng nhận giọng nói.",
  "audio-capture": "Không tìm thấy micro.",
  "no-speech": "Không nghe thấy gì. Hãy bấm micro rồi nói lại.",
  network: "Không kết nối được dịch vụ nhận giọng nói của trình duyệt.",
};

/** Nói thành chữ. onText nhận câu đang nghe được, cập nhật dần. */
export function useDictation(onText: (text: string) => void) {
  const supported = useSyncExternalStore(never, () => Boolean(recognizer()), () => false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Recognition | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  const toggle = () => {
    if (current.current) return current.current.stop();
    const Maker = recognizer();
    if (!Maker) return;
    const r = new Maker();
    r.lang = "vi-VN";
    r.interimResults = true;
    r.onresult = (e) => onText(Array.from(e.results, (part) => part[0].transcript).join("").trim());
    r.onerror = (e) => e.error !== "aborted" && setError(REASON[e.error] ?? "Không nhận được giọng nói. Hãy thử lại.");
    r.onend = () => {
      current.current = null;
      setListening(false);
    };
    setError(null);
    try {
      r.start();
      current.current = r;
      setListening(true);
    } catch {
      setError("Không bật được micro. Hãy thử lại.");
    }
  };
  return { supported, listening, error, toggle };
}

const voiceOf = () => speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().replace("_", "-").startsWith("vi"));
function onVoices(notify: () => void) {
  if (!("speechSynthesis" in window)) return () => undefined;
  speechSynthesis.addEventListener("voiceschanged", notify); // Chrome nạp danh sách giọng sau khi mở trang
  return () => speechSynthesis.removeEventListener("voiceschanged", notify);
}

/** Đọc thành tiếng. supported = false khi máy không có giọng tiếng Việt: giọng nước khác đọc tiếng Việt thì không nghe được. */
export function useSpeaker() {
  const supported = useSyncExternalStore(onVoices, () => "speechSynthesis" in window && Boolean(voiceOf()), () => false);
  const [speaking, setSpeaking] = useState(false);
  const mine = useRef(false);
  const stop = useCallback(() => {
    if (mine.current) speechSynthesis.cancel();
    mine.current = false;
    setSpeaking(false);
  }, []);
  useEffect(() => stop, [stop]);

  const speak = (text: string) => {
    speechSynthesis.cancel();
    const said = new SpeechSynthesisUtterance(text);
    said.lang = "vi-VN";
    said.voice = voiceOf() ?? null;
    said.onend = said.onerror = () => {
      mine.current = false;
      setSpeaking(false);
    };
    mine.current = true;
    setSpeaking(true);
    speechSynthesis.speak(said);
  };
  return { supported, speaking, speak, stop };
}

/** Viết lại cho máy đọc trôi: "3,84 tỷ đ" đọc là "tỷ đồng". */
export const forSpeech = (text: string) =>
  text
    .replace(/(\d|tỷ|triệu) đ(?![\p{L}])/gu, "$1 đồng")
    .replace(/(\d)\.(?=\d{3})/g, "$1")
    .replace(/[“”"]/g, "");
