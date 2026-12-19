export const MOTION_KEY = "motion";

/** Chạy trước khi vẽ trang: theo lựa chọn đã lưu, chưa có thì theo cài đặt "giảm chuyển động" của máy. */
export const MOTION_SCRIPT = `(function(){var m;try{m=localStorage.getItem("${MOTION_KEY}")}catch(e){}
document.documentElement.dataset.motion=m||(matchMedia("(prefers-reduced-motion: reduce)").matches?"calm":"full")})()`;
