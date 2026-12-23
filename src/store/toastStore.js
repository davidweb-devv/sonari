import { create } from "zustand";

let timer;

export const useToast = create((set) => ({
  message: "",
  visible: false,
  show: (message) => {
    clearTimeout(timer);
    set({ message, visible: true });
    timer = setTimeout(() => set({ visible: false }), 2200);
  },
}));