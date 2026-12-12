import NetInfo, { NetInfoState, NetInfoStateType } from '@react-native-community/netinfo';
import { storageService } from '../storage/storage-service';

export interface NetworkStatus {
  isConnected: boolean;
  isInternetReachable: boolean | null;
  type: NetInfoStateType;
  isCellular: boolean;
  isWifi: boolean;
}

export class NetworkService {
  private static instance: NetworkService;
  private currentStatus: NetworkStatus = {
    isConnected: true,
    isInternetReachable: true,
    type: NetInfoStateType.unknown,
    isCellular: false,
    isWifi: false,
  };
  private allowedCellularThisSession = false;
  private listeners: ((status: NetworkStatus) => void)[] = [];
  private reconnectListeners: (() => void)[] = [];
  private hasBeenOffline = false;

  private constructor() {
    this.init();
  }

  public static getInstance(): NetworkService {
    if (!NetworkService.instance) {
      NetworkService.instance = new NetworkService();
    }
    return NetworkService.instance;
  }

  public handleNetInfoState(state: NetInfoState): void {
    const wasConnected = this.currentStatus.isConnected;
    const isCellular = state.type === NetInfoStateType.cellular;
    const isWifi = state.type === NetInfoStateType.wifi;
    const isConnected = !!state.isConnected;

    this.currentStatus = {
      isConnected,
      isInternetReachable: state.isInternetReachable,
      type: state.type,
      isCellular,
      isWifi,
    };

    if (!isConnected) {
      this.hasBeenOffline = true;
    } else if (!wasConnected || this.hasBeenOffline) {
      this.hasBeenOffline = false;
      for (const cb of this.reconnectListeners) {
        try {
          cb();
        } catch {
          // Non-blocking reconnect subscriber error
        }
      }
    }

    for (const listener of this.listeners) {
      listener(this.currentStatus);
    }
  }

  private init(): void {
    NetInfo.addEventListener((state: NetInfoState) => {
      this.handleNetInfoState(state);
    });
    if (typeof NetInfo.fetch === 'function') {
      Promise.resolve(NetInfo.fetch())
        .then((initialState) => {
          if (initialState) {
            this.handleNetInfoState(initialState);
          }
        })
        .catch(() => {});
    }
  }

  public getStatus(): NetworkStatus {
    return this.currentStatus;
  }

  public onReconnect(listener: () => void): () => void {
    this.reconnectListeners.push(listener);
    return () => {
      this.reconnectListeners = this.reconnectListeners.filter((l) => l !== listener);
    };
  }

  public subscribe(listener: (status: NetworkStatus) => void): () => void {
    this.listeners.push(listener);
    listener(this.currentStatus);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  /**
   * Whether to warn user before streaming video over cellular network
   */
  public isWarnOnCellularEnabled(): boolean {
    const setting = storageService.settings.getBoolean('warn_on_cellular');
    return setting !== undefined && setting !== null ? setting : true; // Default to true
  }

  public setWarnOnCellular(enabled: boolean): void {
    storageService.settings.setBoolean('warn_on_cellular', enabled);
  }

  public allowCellularForSession(): void {
    this.allowedCellularThisSession = true;
  }

  public resetSessionCellularAllowance(): void {
    this.allowedCellularThisSession = false;
  }

  /**
   * Returns true if a cellular warning dialog should be presented
   */
  public async shouldWarnForCellular(): Promise<boolean> {
    if (!this.isWarnOnCellularEnabled()) return false;
    if (this.allowedCellularThisSession) return false;

    const state = await NetInfo.fetch();
    return state.type === NetInfoStateType.cellular;
  }
}

export const networkService = NetworkService.getInstance();
