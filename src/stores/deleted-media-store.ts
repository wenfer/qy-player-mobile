import { create } from 'zustand';

interface DeletedMediaState {
  deletedIds: Record<string, number>;
  markDeleted: (itemId: string) => void;
  clearDeleted: () => void;
}

export const useDeletedMediaStore = create<DeletedMediaState>((set) => ({
  deletedIds: {},
  markDeleted: (itemId: string) =>
    set((state) => ({
      deletedIds: { ...state.deletedIds, [itemId]: Date.now() },
    })),
  clearDeleted: () => set({ deletedIds: {} }),
}));
