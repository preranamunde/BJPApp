import ConfigService from './ConfigService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import EncryptedStorage from 'react-native-encrypted-storage';

class ApiService {
  static DEFAULT_TIMEOUT = 30000; // 30 seconds
  static RETRY_ATTEMPTS = 2;

  static getCommonHeaders() {
    return {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
  }

  // Authorization + x-app-key + device headers
  static async getAuthHeaders() {
    try {
      const token = await AsyncStorage.getItem('jwt_token');
      const headers = this.getCommonHeaders();

      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
        console.log('🔐 Authorization header added');
      } else {
        console.warn('⚠️ No token available for auth headers');
      }

      try {
        const appKey = await EncryptedStorage.getItem('APP_KEY');
        if (appKey) {
          headers['x-app-key'] = appKey;
          console.log('🔑 x-app-key header added');
        } else {
          console.warn('⚠️ No app key found for headers');
        }
      } catch (error) {
        console.error('❌ Error getting app key for headers:', error);
      }

      try {
        const DeviceService = require('./DeviceService').default;
        const deviceInfo = await DeviceService.getCompleteDeviceInfo();
        const fingerprint = await DeviceService.getDeviceFingerprint();

        if (deviceInfo.device_aaid && deviceInfo.device_aaid !== 'unknown') {
          headers['x-device-aaid'] = deviceInfo.device_aaid;
        }
        if (fingerprint && fingerprint !== 'unknown') {
          headers['x-device-fingerprint'] = fingerprint;
        }
      } catch (error) {
        console.error('❌ Error getting device info for headers:', error);
      }

      return headers;
    } catch (error) {
      console.error('❌ Error getting auth headers:', error);
      return this.getCommonHeaders();
    }
  }

  // ✅ NEW: Headers for PRE-LOGIN calls (x-app-key + device headers, NO Authorization)
  static async getPublicHeaders() {
    const headers = await this.getAuthHeaders();
    delete headers['Authorization'];
    return headers;
  }

  static async makeRequest(endpoint, options = {}, requiresAuth = false, retryCount = 0) {
    try {
      const {
        method = 'GET',
        body = null,
        headers = {},
        timeout = this.DEFAULT_TIMEOUT,
        isFormData = false,
      } = options;

      const requestHeaders = requiresAuth
        ? await this.getAuthHeaders()
        : this.getCommonHeaders();

      const finalHeaders = {
        ...requestHeaders,
        ...headers,
      };

      if (isFormData) {
        delete finalHeaders['Content-Type'];
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeout);

      console.log(`📞 Making ${method} request to:`, endpoint);
      console.log('📋 Request headers:', {
        ...finalHeaders,
        Authorization: finalHeaders.Authorization
          ? `Bearer ***${finalHeaders.Authorization.slice(-10)}`
          : 'Not set',
      });

      const requestOptions = {
        method,
        headers: finalHeaders,
        signal: controller.signal,
      };

      if (body && method !== 'GET') {
        requestOptions.body = isFormData ? body : JSON.stringify(body);
      }

      const response = await fetch(endpoint, requestOptions);
      clearTimeout(timeoutId);

      console.log(`📨 Response status: ${response.status}`);

      const contentType = response.headers.get('content-type');
      let responseData;

      if (contentType && contentType.includes('application/json')) {
        responseData = await response.json();
      } else {
        responseData = await response.text();
      }

      if (response.ok) {
        console.log('✅ Request successful');
        return {
          success: true,
          data: responseData,
          status: response.status,
          headers: response.headers,
        };
      } else {
        console.log('❌ Request failed:', responseData);
        return {
          success: false,
          error: responseData,
          status: response.status,
          message: responseData.message || `Request failed with status ${response.status}`,
        };
      }
    } catch (error) {
      console.error('❌ Request error:', error);

      if (error.name === 'AbortError') {
        return {
          success: false,
          error: 'Request timeout',
          message: 'Request timeout. Please try again.',
        };
      }

      if (error.message.includes('Network request failed') || error.message.includes('fetch')) {
        if (retryCount < this.RETRY_ATTEMPTS) {
          console.log(`🔄 Retrying request (attempt ${retryCount + 1}/${this.RETRY_ATTEMPTS})`);
          await this.delay(1000 * (retryCount + 1));
          return this.makeRequest(endpoint, options, requiresAuth, retryCount + 1);
        }

        return {
          success: false,
          error: 'Network error',
          message: 'Network error. Please check your internet connection and ensure the server is running.',
        };
      }

      return {
        success: false,
        error: error.message,
        message: 'An unexpected error occurred. Please try again.',
      };
    }
  }

  static async authenticatedRequest(endpoint, options = {}) {
    try {
      let result = await this.makeRequest(endpoint, options, true);

      if (!result.success && result.status === 401) {
        // ✅ NEW GUARD: if there is no refresh token, user isn't logged in.
        // Just return the 401, don't trigger a forced logout / "session expired".
        const hasRefresh = await AsyncStorage.getItem('refresh_token');
        if (!hasRefresh) {
          return result;
        }

        console.log('🔄 Got 401, attempting token refresh...');

        const refreshResult = await this.refreshToken();
        if (refreshResult.success) {
          console.log('✅ Token refreshed, retrying request');
          result = await this.makeRequest(endpoint, options, true);
        } else {
          console.log('❌ Token refresh failed - triggering session expiry');

          try {
            const AuthService = require('../utils/AuthService').default;
            if (AuthService && AuthService.triggerSessionExpiry) {
              await AuthService.triggerSessionExpiry();
            }
          } catch (importError) {
            console.warn('⚠️ Could not trigger session expiry from ApiService:', importError.message);
          }

          return {
            success: false,
            error: 'Authentication failed',
            status: 401,
            message: 'Your session has expired. Please login again.',
          };
        }
      }

      return result;
    } catch (error) {
      console.error('❌ Authenticated request error:', error);
      return {
        success: false,
        error: error.message,
        message: 'An error occurred while making authenticated request.',
      };
    }
  }

  static async refreshToken() {
    try {
      const refreshToken = await AsyncStorage.getItem('refresh_token');
      if (!refreshToken) {
        throw new Error('No refresh token available');
      }

      let userEmail = '';
      let leaderMobile = '';
      try {
        const userData = await AsyncStorage.getItem('userData');
        if (userData) {
          const parsed = JSON.parse(userData);
          userEmail = parsed.email || parsed.user_email_id || '';
        }
        leaderMobile = (await EncryptedStorage.getItem('OWNER_MOBILE')) || '7702000725';
      } catch (e) {
        console.error('Error getting user data for refresh:', e);
        leaderMobile = '7702000725';
      }

      const endpoints = await ConfigService.getApiEndpoints();
      const accessToken = await AsyncStorage.getItem('jwt_token');

      let appKey = '';
      try {
        appKey = await EncryptedStorage.getItem('APP_KEY');
      } catch (error) {
        console.error('❌ Error getting app key:', error);
      }

      const headers = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      };
      if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
      if (appKey) headers['x-app-key'] = appKey;

      const requestBody = {
        leader_regd_mobile_no: leaderMobile,
        user_email_id: userEmail,
        refresh_token: refreshToken,
      };

      console.log('🔄 Refresh token request:', {
        endpoint: endpoints.auth.refreshToken,
        hasAuth: !!accessToken,
        hasAppKey: !!appKey,
      });

      const result = await this.makeRequest(
        endpoints.auth.refreshToken,
        { method: 'POST', body: requestBody, headers },
        false
      );

      if (result.success && (result.data.accessToken || result.data.token)) {
        const newAccessToken = result.data.accessToken || result.data.token;
        const newRefreshToken = result.data.refreshToken || refreshToken;

        await AsyncStorage.setItem('jwt_token', newAccessToken);
        await AsyncStorage.setItem('refresh_token', newRefreshToken);

        console.log('✅ Tokens refreshed successfully');
        return {
          success: true,
          tokens: { accessToken: newAccessToken, refreshToken: newRefreshToken },
        };
      } else {
        console.error('❌ Token refresh failed:', result);

        if (result.status === 401 && result.message && result.message.includes('expired')) {
          console.log('🔴 REFRESH TOKEN EXPIRED - User must login again');
          try {
            const AuthService = require('../utils/AuthService').default;
            if (AuthService && AuthService.triggerSessionExpiry) {
              await AuthService.triggerSessionExpiry(true);
            }
          } catch (importError) {
            console.warn('⚠️ Could not trigger session expiry:', importError.message);
          }
        }

        throw new Error(result.message || 'Token refresh failed');
      }
    } catch (error) {
      console.error('❌ Token refresh error:', error);

      try {
        const AuthService = require('../utils/AuthService').default;
        if (AuthService && AuthService.triggerSessionExpiry) {
          await AuthService.triggerSessionExpiry(true);
        }
      } catch (importError) {
        console.warn('⚠️ Could not trigger session expiry:', importError.message);
      }

      return { success: false, error: error.message };
    }
  }

  static delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // ---------- Plain requests ----------
  static async get(endpoint, headers = {}) {
    return this.makeRequest(endpoint, { method: 'GET', headers }, false);
  }

  static async authGet(endpoint, customHeaders = {}) {
    return this.authenticatedRequest(endpoint, { method: 'GET', headers: customHeaders });
  }

  static async post(endpoint, body = null, headers = {}, isFormData = false) {
    return this.makeRequest(endpoint, { method: 'POST', body, headers, isFormData }, false);
  }

  static async authPost(endpoint, body = null, headers = {}, isFormData = false) {
    return this.authenticatedRequest(endpoint, { method: 'POST', body, headers, isFormData });
  }

  // ✅ NEW: PRE-LOGIN POST (registration, email verify, OTP). No token, no refresh, no logout.
  static async publicPost(endpoint, body = null, headers = {}, isFormData = false) {
    const publicHeaders = await this.getPublicHeaders();
    return this.makeRequest(
      endpoint,
      { method: 'POST', body, headers: { ...publicHeaders, ...headers }, isFormData },
      false
    );
  }

  static async put(endpoint, body = null, headers = {}, isFormData = false) {
    return this.makeRequest(endpoint, { method: 'PUT', body, headers, isFormData }, false);
  }

  static async authPut(endpoint, body = null, headers = {}, isFormData = false) {
    return this.authenticatedRequest(endpoint, { method: 'PUT', body, headers, isFormData });
  }

  // ✅ NEW: PRE-LOGIN PUT (forgot password reset). No token.
  static async publicPut(endpoint, body = null, headers = {}, isFormData = false) {
    const publicHeaders = await this.getPublicHeaders();
    return this.makeRequest(
      endpoint,
      { method: 'PUT', body, headers: { ...publicHeaders, ...headers }, isFormData },
      false
    );
  }

  static async delete(endpoint, headers = {}) {
    return this.makeRequest(endpoint, { method: 'DELETE', headers }, false);
  }

  static async authDelete(endpoint, body = null, headers = {}) {
    return this.authenticatedRequest(endpoint, { method: 'DELETE', body, headers });
  }

  static async patch(endpoint, body = null, headers = {}, isFormData = false) {
    return this.makeRequest(endpoint, { method: 'PATCH', body, headers, isFormData }, false);
  }

  static async authPatch(endpoint, body = null, headers = {}, isFormData = false) {
    return this.authenticatedRequest(endpoint, { method: 'PATCH', body, headers, isFormData });
  }

  static async uploadFile(endpoint, formData, onProgress = null) {
    try {
      const headers = await this.getAuthHeaders();
      delete headers['Content-Type'];

      return this.authenticatedRequest(endpoint, {
        method: 'POST',
        body: formData,
        headers,
        isFormData: true,
      });
    } catch (error) {
      console.error('❌ File upload error:', error);
      return {
        success: false,
        error: error.message,
        message: 'File upload failed. Please try again.',
      };
    }
  }

  static async downloadFile(endpoint, filename) {
    try {
      const result = await this.authenticatedRequest(endpoint);

      if (result.success) {
        return { success: true, data: result.data, filename };
      }
      return result;
    } catch (error) {
      console.error('❌ File download error:', error);
      return {
        success: false,
        error: error.message,
        message: 'File download failed. Please try again.',
      };
    }
  }
}

export default ApiService;