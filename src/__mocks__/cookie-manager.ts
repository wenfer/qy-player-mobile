const CookieManager = {
  get: jest.fn().mockResolvedValue({}),
  getAll: jest.fn().mockResolvedValue({}),
  set: jest.fn().mockResolvedValue(true),
  clearByName: jest.fn().mockResolvedValue(true),
  clearAll: jest.fn().mockResolvedValue(true),
  clearAllStores: jest.fn().mockResolvedValue(true),
  flush: jest.fn().mockResolvedValue(undefined),
};

export default CookieManager;
