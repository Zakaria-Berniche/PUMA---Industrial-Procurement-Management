import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useStore } from '../store/useStore';
import { setAccessToken } from '../lib/api';

describe('C14 — Complete browser storage purge on logout', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('deletes puma-task-storage and puma_token from localStorage without Zustand persist recreating the key', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));

    setAccessToken('in_memory_jwt_sample');
    useStore.setState({
      isAuthenticated: true,
      currentUser: {
        id: 'u_test_c14',
        name: 'Utilisateur Test',
        email: 'test@grupopuma-dz.com',
        role: 'Collaborateur',
        department: 'Achat',
        isActive: true
      }
    });

    // Confirm persist wrote puma-task-storage before logout
    expect(localStorage.getItem('puma-task-storage')).not.toBeNull();

    await useStore.getState().logout();

    expect(fetchSpy).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }));
    expect(useStore.getState().isAuthenticated).toBe(false);
    expect(useStore.getState().currentUser).toBeNull();
    // C14: puma-task-storage MUST NOT exist in localStorage after logout
    expect(localStorage.getItem('puma-task-storage')).toBeNull();
    expect(localStorage.getItem('puma_token')).toBeNull();
  });
});
