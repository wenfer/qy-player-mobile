import { useDrawerStore } from '../stores/drawer-store';
import { navigateTab } from '../navigation/navigation-service';

const mockNavigate = jest.fn();
let mockIsReady = true;

jest.mock('@react-navigation/native', () => ({
  createNavigationContainerRef: () => ({
    isReady: () => mockIsReady,
    navigate: (...args: any[]) => mockNavigate(...args),
  }),
}));

describe('Drawer Store & Navigation Service', () => {
  beforeEach(() => {
    useDrawerStore.setState({ isOpen: false });
    mockNavigate.mockClear();
    mockIsReady = true;
  });

  it('should initialize with drawer closed', () => {
    expect(useDrawerStore.getState().isOpen).toBe(false);
  });

  it('should open and close drawer', () => {
    useDrawerStore.getState().openDrawer();
    expect(useDrawerStore.getState().isOpen).toBe(true);

    useDrawerStore.getState().closeDrawer();
    expect(useDrawerStore.getState().isOpen).toBe(false);
  });

  it('should toggle drawer state', () => {
    useDrawerStore.getState().toggleDrawer();
    expect(useDrawerStore.getState().isOpen).toBe(true);

    useDrawerStore.getState().toggleDrawer();
    expect(useDrawerStore.getState().isOpen).toBe(false);
  });

  it('should call navigate when isReady() is true', () => {
    mockIsReady = true;
    navigateTab('LibrariesTab', { mode: 'custom' });
    expect(mockNavigate).toHaveBeenCalledWith('LibrariesTab', { mode: 'custom' });
  });

  it('should not navigate if isReady() is false', () => {
    mockIsReady = false;
    expect(() => navigateTab('HomeTab')).not.toThrow();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
