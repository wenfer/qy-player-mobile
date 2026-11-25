import { navigateTab } from '../navigation/navigation-service';

const mockNavigate = jest.fn();
let mockIsReady = true;

jest.mock('@react-navigation/native', () => ({
  createNavigationContainerRef: () => ({
    isReady: () => mockIsReady,
    navigate: (...args: any[]) => mockNavigate(...args),
  }),
}));

describe('Navigation Service', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockIsReady = true;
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
