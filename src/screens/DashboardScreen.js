import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  ActivityIndicator,
  Alert,
  TouchableOpacity,
  RefreshControl,
  ScrollView,
  Modal,
  Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import EncryptedStorage from 'react-native-encrypted-storage';
import { useFocusEffect } from '@react-navigation/native';
import ConfigService from '../services/ConfigService';
import { launchImageLibrary } from 'react-native-image-picker';
import { getCurrentUserRole, checkIfCurrentUserIsAdmin } from '../../App';
import ApiService from '../services/ApiService';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { useTranslation } from '../context/TranslationContext';
import TranslatableText from '../components/TranslatableText';

// ============================================
// HELPERS
// ============================================

// Neutral placeholder (NO remote fallback photo is ever used)
const ProfilePlaceholder = ({ size = 120 }) => (
  <View
    style={{
      width: size,
      height: size,
      borderRadius: size / 2,
      backgroundColor: '#f0f0f0',
      justifyContent: 'center',
      alignItems: 'center',
    }}
  >
    <Icon name="person" size={size * 0.6} color="#bdc3c7" />
  </View>
);

// Extract a numeric count from the different response shapes
const extractCount = (data) => {
  if (typeof data === 'number') return data;
  if (data && data.count !== undefined) return data.count;
  if (data && data.data !== undefined) return data.data;
  if (data && data.total !== undefined) return data.total;
  return 0;
};

// ============================================
// THREE DOT MENU COMPONENT (Reusable)
// ============================================
const ThreeDotMenu = ({ visible, position, onEdit, onDelete, onDismiss }) => {
  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={onDismiss}>
      <TouchableOpacity style={styles.dropdownOverlay} activeOpacity={1} onPress={onDismiss}>
        <View style={[styles.dropdownMenu, { top: position.y, left: position.x - 120 }]}>
          <TouchableOpacity style={styles.dropdownItem} onPress={onEdit} activeOpacity={0.7}>
            <Text style={styles.dropdownItemIcon}>✏️</Text>
            <Text style={styles.dropdownItemText}>Edit</Text>
          </TouchableOpacity>

          <View style={styles.dropdownSeparator} />

          <TouchableOpacity
            style={[styles.dropdownItem, styles.dropdownDeleteItem]}
            onPress={onDelete}
            activeOpacity={0.7}
          >
            <Text style={styles.dropdownItemIcon}>🗑️</Text>
            <Text style={[styles.dropdownItemText, styles.dropdownDeleteText]}>Delete</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
};

// ============================================
// EDIT DASHBOARD BANNER MODAL COMPONENT
// ============================================
const EditDashboardBannerModal = ({ visible, item, onClose, onSave }) => {
  const [selectedImage, setSelectedImage] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (item) {
      setSelectedImage(null);
    }
  }, [item]);

  const handlePickImage = () => {
    const options = { mediaType: 'photo', quality: 0.8, maxWidth: 1920, maxHeight: 1080 };

    launchImageLibrary(options, (response) => {
      if (response.didCancel) {
        console.log('User cancelled image picker');
      } else if (response.errorCode) {
        Alert.alert('Error', response.errorMessage);
      } else if (response.assets && response.assets[0]) {
        setSelectedImage(response.assets[0]);
      }
    });
  };

  const handleSave = async () => {
    if (!selectedImage) {
      Alert.alert('Validation Error', 'Please select a new banner image');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: item._id || item.id,
        media_header: item.media_header || '',
        media_narration: item.media_narration || '',
        media_url: item.media_url || '',
        media_type: 'Dashboard',
        media_file: selectedImage,
      });
      onClose();
    } catch (error) {
      Alert.alert('Error', 'Failed to update dashboard banner');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Edit Dashboard Banner</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.closeButton}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalContent}>
            <Text style={styles.label}>Dashboard Banner Image</Text>
            <TouchableOpacity style={styles.imagePickerButton} onPress={handlePickImage}>
              <Icon name="image" size={24} color="#e16e2b" />
              <Text style={styles.imagePickerText}>
                {selectedImage ? 'Change Banner Image' : 'Select New Banner Image'}
              </Text>
            </TouchableOpacity>

            {selectedImage && (
              <View style={styles.selectedImagePreview}>
                <Image source={{ uri: selectedImage.uri }} style={styles.previewImage} resizeMode="cover" />
                <Text style={styles.imageInfoText}>
                  {selectedImage.fileName || 'New banner image selected'}
                </Text>
              </View>
            )}
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={onClose}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modalButton, styles.saveButton]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveButtonText}>Save Banner</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

// ============================================
// ADD DASHBOARD BANNER MODAL COMPONENT
// ============================================
const AddDashboardBannerModal = ({ visible, onClose, onSave }) => {
  const [selectedImage, setSelectedImage] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setSelectedImage(null);
    }
  }, [visible]);

  const handlePickImage = () => {
    const options = { mediaType: 'photo', quality: 0.8, maxWidth: 1920, maxHeight: 1080 };

    launchImageLibrary(options, (response) => {
      if (response.didCancel) {
        console.log('User cancelled image picker');
      } else if (response.errorCode) {
        Alert.alert('Error', response.errorMessage);
      } else if (response.assets && response.assets[0]) {
        setSelectedImage(response.assets[0]);
      }
    });
  };

  const handleSave = async () => {
    if (!selectedImage) {
      Alert.alert('Validation Error', 'Please select an image');
      return;
    }

    setSaving(true);
    try {
      await onSave(selectedImage);
      onClose();
    } catch (error) {
      Alert.alert('Error', 'Failed to add dashboard banner');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add New Dashboard Banner</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.closeButton}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalContent}>
            <Text style={styles.label}>Dashboard Banner Image *</Text>
            <TouchableOpacity style={styles.imagePickerButton} onPress={handlePickImage}>
              <Icon name="image" size={24} color="#e16e2b" />
              <Text style={styles.imagePickerText}>
                {selectedImage ? 'Change Image' : 'Choose Image'}
              </Text>
            </TouchableOpacity>

            {selectedImage && (
              <View style={styles.selectedImagePreview}>
                <Image source={{ uri: selectedImage.uri }} style={styles.previewImage} resizeMode="cover" />
                <Text style={styles.imageInfoText}>{selectedImage.fileName || 'Image selected'}</Text>
              </View>
            )}
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity style={[styles.modalButton, styles.cancelButton]} onPress={onClose}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modalButton, styles.saveButton]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveButtonText}>Add Banner</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

// ============================================
// DASHBOARD BANNER IMAGE ITEM
// ============================================
const DashboardBannerImage = React.memo(({ item, index, memberId, onEdit, onDelete, isAdmin }) => {
  const [imageUri, setImageUri] = useState(null);
  const [loading, setLoading] = useState(true);
  const [imageError, setImageError] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0 });

  useEffect(() => {
    let mounted = true;

    const loadDashboardBannerImage = async () => {
      if (!item.media_file) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setImageError(false);

      try {
        const currentUserInfo = await getCurrentUserRole();
        const userEmailId = currentUserInfo.loggedin_email || '';

        let mediaUrl = item.media_file;

        if (mediaUrl.startsWith('http://') || mediaUrl.startsWith('https://')) {
          if (mediaUrl.includes('ngrok-free.app:')) {
            mediaUrl = mediaUrl.replace(/:(\d+)\//, '/');
          }
          if (mediaUrl.includes('localhost:')) {
            const baseUrl = await ConfigService.getBaseUrl();
            mediaUrl = mediaUrl.replace(/http:\/\/localhost:\d+/, baseUrl);
          }
        } else {
          const baseUrl = await ConfigService.getBaseUrl();
          const cleanMediaFile = mediaUrl.replace(/^[\\\/]+/, '');
          const encodedMediaFile = encodeURIComponent(cleanMediaFile);
          const encodedEmail = encodeURIComponent(userEmailId);

          mediaUrl = `${baseUrl}/api/mediacorner/asset/?leader_regd_mobile_no=${memberId}&user_email_id=${encodedEmail}&media_file=${encodedMediaFile}`;
        }

        const appKey = await EncryptedStorage.getItem('APP_KEY');
        const accessToken =
          (await EncryptedStorage.getItem('ACCESS_TOKEN')) ||
          (await AsyncStorage.getItem('userAccessToken')) ||
          (await AsyncStorage.getItem('jwt_token'));

        const response = await fetch(mediaUrl, {
          method: 'GET',
          headers: {
            'x-app-key': appKey || '',
            Authorization: `Bearer ${accessToken || ''}`,
            'ngrok-skip-browser-warning': 'true',
            Accept: 'image/*',
          },
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const blob = await response.blob();
        const reader = new FileReader();

        reader.onloadend = () => {
          if (mounted) {
            setImageUri(reader.result);
            setLoading(false);
          }
        };

        reader.onerror = (error) => {
          console.error('❌ FileReader error:', error);
          if (mounted) {
            setImageError(true);
            setLoading(false);
          }
        };

        reader.readAsDataURL(blob);
      } catch (error) {
        console.error('❌ Error loading Dashboard banner image:', error);
        if (mounted) {
          setImageError(true);
          setLoading(false);
        }
      }
    };

    loadDashboardBannerImage();

    return () => {
      mounted = false;
    };
  }, [item.media_file, memberId]);

  const handleMenuPress = (event) => {
    const { pageX, pageY } = event.nativeEvent;
    setMenuPosition({ x: pageX, y: pageY + 10 });
    setMenuVisible(true);
  };

  const handleEdit = () => {
    setMenuVisible(false);
    onEdit(item);
  };

  const handleDelete = () => {
    setMenuVisible(false);
    Alert.alert('Delete Dashboard Banner', 'Are you sure you want to delete this banner?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes', onPress: () => onDelete(item), style: 'destructive' },
    ]);
  };

  return (
    <View style={styles.dashboardMediaItem}>
      {isAdmin && (
        <TouchableOpacity
          style={styles.dashboardMediaMenuButton}
          onPress={handleMenuPress}
          activeOpacity={0.7}
        >
          <Text style={styles.dashboardMediaMenuIcon}>⋮</Text>
        </TouchableOpacity>
      )}

      <ThreeDotMenu
        visible={menuVisible}
        position={menuPosition}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onDismiss={() => setMenuVisible(false)}
      />

      {loading && (
        <View style={styles.dashboardMediaLoadingContainer}>
          <ActivityIndicator size="large" color="#e16e2b" />
        </View>
      )}

      {!loading && imageError && (
        <View style={styles.dashboardMediaErrorContainer}>
          <Text style={styles.dashboardMediaErrorIcon}>📷</Text>
          <Text style={styles.dashboardMediaErrorText}>Image unavailable</Text>
        </View>
      )}

      {!loading && !imageError && imageUri && (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => {
            if (item.media_url && item.media_url.trim() !== '') {
              Linking.openURL(item.media_url).catch((err) => {
                console.error('Failed to open URL:', err);
                Alert.alert('Error', 'Could not open the link');
              });
            } else {
              Alert.alert('Info', 'No URL available for this banner');
            }
          }}
        >
          <Image source={{ uri: imageUri }} style={styles.dashboardMediaImage} resizeMode="cover" />
        </TouchableOpacity>
      )}
    </View>
  );
});

// ============================================
// MAIN DASHBOARD SCREEN
// ============================================
const DashboardScreen = ({ navigation }) => {
  const [counts, setCounts] = useState({
    APPEAL: 0,
    APPOINTMENT: 0,
    GRIEVANCE: 0,
    COMPLAINTS: 0,
    FEEDBACK: 0,
    ISSUES: 0,
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userInfo, setUserInfo] = useState({ leaderMobile: '', userEmail: '' });

  // Dashboard banner states
  const [dashboardBannersData, setDashboardBannersData] = useState([]);
  const [dashboardBannersLoading, setDashboardBannersLoading] = useState(false);
  const [editBannerModalVisible, setEditBannerModalVisible] = useState(false);
  const [selectedBanner, setSelectedBanner] = useState(null);
  const [addBannerModalVisible, setAddBannerModalVisible] = useState(false);

  // Role-based access
  const [isAdmin, setIsAdmin] = useState(false);
  const [userRole, setUserRole] = useState('user');
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  // Auto-scroll
  const scrollViewRef = useRef(null);
  const [currentBannerIndex, setCurrentBannerIndex] = useState(0);
  const autoScrollInterval = useRef(null);

  // Leader profile image
  // ✅ start as "loading" so no fallback/other person's photo ever flashes
  const [leaderProfileImage, setLeaderProfileImage] = useState(null);
  const [leaderImageLoading, setLeaderImageLoading] = useState(true);
  const [editProfileImageModalVisible, setEditProfileImageModalVisible] = useState(false);
  const [selectedProfileImage, setSelectedProfileImage] = useState(null);
  const [profileImageLoading, setProfileImageLoading] = useState(false);

  const { isTranslating } = useTranslation();
  const fontSize = 16;

  useFocusEffect(
    React.useCallback(() => {
      loadUserInfoAndCounts();
    }, [])
  );

  // Auto-scroll effect (non-admin users only)
  useEffect(() => {
    if (!isAdmin && dashboardBannersData && dashboardBannersData.length > 1 && !dashboardBannersLoading) {
      if (autoScrollInterval.current) {
        clearInterval(autoScrollInterval.current);
      }

      autoScrollInterval.current = setInterval(() => {
        setCurrentBannerIndex((prevIndex) => {
          const nextIndex = (prevIndex + 1) % dashboardBannersData.length;
          if (scrollViewRef.current) {
            scrollViewRef.current.scrollTo({ x: nextIndex * (330 + 15), animated: true });
          }
          return nextIndex;
        });
      }, 3000);

      return () => {
        if (autoScrollInterval.current) {
          clearInterval(autoScrollInterval.current);
        }
      };
    }
  }, [isAdmin, dashboardBannersData, dashboardBannersLoading]);

  const getUserInfo = async () => {
    try {
      let leaderMobile = '';

      const mobileFields = [
        'mobile_no', 'mobile_number', 'regdMobileNo', 'regd_mobile_no',
        'client_mobile', 'owner_mobile', 'phone', 'mobileNo', 'Mobile',
        'mobile', 'contact', 'phoneNumber', 'contactNumber',
      ];

      // Priority 1: OWNER_MOBILE
      try {
        const ownerMobile = await EncryptedStorage.getItem('OWNER_MOBILE');
        if (ownerMobile && ownerMobile.trim() !== '') {
          leaderMobile = ownerMobile.trim();
        }
      } catch (error) {
        console.log('⚠️ Error reading OWNER_MOBILE:', error.message);
      }

      // Priority 2: AppOwnerInfo (EncryptedStorage)
      if (!leaderMobile) {
        try {
          const encryptedAppOwnerInfo = await EncryptedStorage.getItem('AppOwnerInfo');
          if (encryptedAppOwnerInfo) {
            const ownerInfo = JSON.parse(encryptedAppOwnerInfo);
            for (const field of mobileFields) {
              if (ownerInfo[field]) {
                leaderMobile = String(ownerInfo[field]).trim();
                break;
              }
            }
          }
        } catch (error) {
          console.log('⚠️ Error reading AppOwnerInfo from EncryptedStorage:', error.message);
        }
      }

      // Priority 3: AppOwnerInfo (AsyncStorage)
      if (!leaderMobile) {
        try {
          const appOwnerInfo = await AsyncStorage.getItem('appOwnerInfo');
          if (appOwnerInfo) {
            const ownerInfo = JSON.parse(appOwnerInfo);
            for (const field of mobileFields) {
              if (ownerInfo[field]) {
                leaderMobile = String(ownerInfo[field]).trim();
                break;
              }
            }
          }
        } catch (error) {
          console.log('⚠️ Error reading AppOwnerInfo from AsyncStorage:', error.message);
        }
      }

      let userEmail = '';
      try {
        userEmail =
          (await AsyncStorage.getItem('userEmail')) ||
          (await AsyncStorage.getItem('user_email')) ||
          (await EncryptedStorage.getItem('LOGGED_IN_EMAIL')) ||
          '';
      } catch (error) {
        console.log('⚠️ Error reading user email:', error.message);
      }

      const userInfoData = { leaderMobile: leaderMobile || '', userEmail: userEmail || '' };
      setUserInfo(userInfoData);

      console.log('📱 DASHBOARD USER INFO:', {
        mobile: leaderMobile || '(EMPTY - ERROR!)',
        email: userEmail || '(EMPTY)',
      });

      if (!leaderMobile) {
        Alert.alert('Configuration Error', 'Owner mobile number not found. Please restart the app.', [
          { text: 'OK' },
        ]);
      }

      return userInfoData;
    } catch (error) {
      console.error('❌ Error getting user info for dashboard:', error);
      return { leaderMobile: '', userEmail: '' };
    }
  };

  const checkAdminRole = async () => {
    try {
      const adminCheck = await checkIfCurrentUserIsAdmin();
      const currentRole = await getCurrentUserRole();

      setIsAdmin(adminCheck.isAdmin);
      setUserRole(currentRole.userRole);
      setIsLoggedIn(currentRole.isLoggedIn);

      return adminCheck.isAdmin;
    } catch (error) {
      console.error('❌ Error checking admin role in dashboard:', error);
      setIsAdmin(false);
      setUserRole('user');
      setIsLoggedIn(false);
      return false;
    }
  };

  const getAuthHeaders = async () => {
    const accessToken =
      (await AsyncStorage.getItem('userAccessToken')) ||
      (await AsyncStorage.getItem('jwt_token')) ||
      (await EncryptedStorage.getItem('ACCESS_TOKEN'));

    const appKey = await EncryptedStorage.getItem('APP_KEY');

    if (!accessToken || !appKey) {
      throw new Error('Missing authentication credentials');
    }

    return {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
      'x-app-key': appKey,
    };
  };

  // Fetch dashboard banners (media_type=Dashboard)
  const fetchDashboardBanners = async (memberIdentifier, userEmailId) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();

      const url = `${baseUrl}/api/mediacorner/?leader_regd_mobile_no=${encodeURIComponent(
        memberIdentifier
      )}&user_email_id=${encodeURIComponent(userEmailId)}&media_type=Dashboard`;

      const result = await ApiService.authGet(url);

      if (result?.success && Array.isArray(result.data)) {
        return { success: true, data: result.data };
      }
      return { success: true, data: [] };
    } catch (error) {
      console.error('❌ Dashboard banners error:', error);
      return { success: false, data: [] };
    }
  };

  // Fetch leader photo from coordinates API
  const fetchLeaderPhoto = async (memberIdentifier, userEmailId) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();

      const endpoint = `${baseUrl}/api/coordinates/?leader_regd_mobile_no=${encodeURIComponent(
        memberIdentifier
      )}&user_email_id=${encodeURIComponent(userEmailId)}`;

      const result = await ApiService.authGet(endpoint);

      if (result.success && result.data && result.data.leader_coordinates) {
        const leaderData = result.data.leader_coordinates;
        const rawPhotoUrl = leaderData.leader_photo || leaderData.profile_image;

        if (rawPhotoUrl) {
          let normalizedPhotoUrl = rawPhotoUrl;

          if (normalizedPhotoUrl.startsWith('http://') || normalizedPhotoUrl.startsWith('https://')) {
            if (normalizedPhotoUrl.includes(':5000') || normalizedPhotoUrl.includes('ngrok-free.dev:')) {
              normalizedPhotoUrl = normalizedPhotoUrl.replace(/:(\d+)\//, '/');
            }
            if (normalizedPhotoUrl.includes('localhost')) {
              normalizedPhotoUrl = normalizedPhotoUrl.replace(/http:\/\/localhost:\d+/, baseUrl);
            }
          } else {
            const cleanPath = normalizedPhotoUrl.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
            const filename = cleanPath.split('/').pop();
            normalizedPhotoUrl = `${baseUrl}/leader/${filename}`;
          }

          // Cache buster to force reload
          normalizedPhotoUrl = `${normalizedPhotoUrl}?t=${Date.now()}`;

          return { success: true, photoUrl: normalizedPhotoUrl, error: null };
        }
      }

      return { success: true, photoUrl: null, error: null };
    } catch (error) {
      console.error('❌ Error fetching leader photo:', error);
      return { success: false, photoUrl: null, error: error.message };
    }
  };

  const fetchGrievanceCounts = async (info) => {
    const requestTypes = [
      { type: 'Appeal', key: 'APPEAL' },
      { type: 'Grievance', key: 'GRIEVANCE' },
      { type: 'Complaints', key: 'COMPLAINTS' },
    ];
    const result = { APPEAL: 0, GRIEVANCE: 0, COMPLAINTS: 0 };

    try {
      const headers = await getAuthHeaders();
      const baseUrl = await ConfigService.getBaseUrl();
      const encodedMobile = encodeURIComponent(info.leaderMobile);
      const encodedEmail = encodeURIComponent(info.userEmail);

      for (const { type, key } of requestTypes) {
        try {
          const apiUrl = `${baseUrl}/api/grievances/countstatus?leader_regd_mobile_no=${encodedMobile}&user_email_id=${encodedEmail}&request_type=${encodeURIComponent(
            type
          )}&status=${encodeURIComponent('Open')}`;

          const response = await fetch(apiUrl, { method: 'GET', headers });
          const responseText = await response.text();

          let responseData;
          try {
            responseData = JSON.parse(responseText);
          } catch (parseError) {
            result[key] = 0;
            continue;
          }

          result[key] = response.ok ? extractCount(responseData) || 0 : 0;
        } catch (error) {
          console.error(`❌ Error fetching ${type} count:`, error);
          result[key] = 0;
        }
      }
      return result;
    } catch (error) {
      console.error('❌ Error in fetchGrievanceCounts:', error);
      return result;
    }
  };

  const fetchAppointmentCount = async (info) => {
    try {
      const headers = await getAuthHeaders();
      const baseUrl = await ConfigService.getBaseUrl();
      const encodedMobile = encodeURIComponent(info.leaderMobile);
      const encodedEmail = encodeURIComponent(info.userEmail);

      let apiUrl = `${baseUrl}/api/appointments/countstatus?leader_regd_mobile_no=${encodedMobile}&user_email_id=${encodedEmail}&status=Open`;
      let response = await fetch(apiUrl, { method: 'GET', headers });
      let responseText = await response.text();

      if (!response.ok) {
        apiUrl = `${baseUrl}/api/appointments/count?leader_regd_mobile_no=${encodedMobile}&user_email_id=${encodedEmail}`;
        response = await fetch(apiUrl, { method: 'GET', headers });
        responseText = await response.text();
      }

      let responseData;
      try {
        responseData = JSON.parse(responseText);
      } catch (parseError) {
        return 0;
      }

      return response.ok ? extractCount(responseData) || 0 : 0;
    } catch (error) {
      console.error('❌ Error fetching appointment count:', error);
      return 0;
    }
  };

  const fetchFeedbackCounts = async (info) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const headers = await getAuthHeaders();
      const encodedMobile = encodeURIComponent(info.leaderMobile);
      const encodedEmail = encodeURIComponent(info.userEmail);

      const getCount = async (ufType) => {
        const url = `${baseUrl}/api/userfeedback/count?leader_regd_mobile_no=${encodedMobile}&user_email_id=${encodedEmail}&uf_type=${ufType}`;
        const response = await fetch(url, { method: 'GET', headers });
        const text = await response.text();
        try {
          return extractCount(JSON.parse(text)) || 0;
        } catch (parseError) {
          console.error(`Failed to parse ${ufType} count:`, parseError);
          return 0;
        }
      };

      const feedback = await getCount('feedback');
      const issues = await getCount('bug');

      return { FEEDBACK: feedback, ISSUES: issues };
    } catch (error) {
      console.error('❌ Error fetching feedback/issues counts:', error);
      return { FEEDBACK: 0, ISSUES: 0 };
    }
  };

  const loadUserInfoAndCounts = async () => {
    setLoading(true);
    setLeaderImageLoading(true); // ✅ show spinner (not any old/fallback photo) while refreshing
    try {
      await checkAdminRole();

      const userInfoData = await getUserInfo();

      if (!userInfoData.leaderMobile || !userInfoData.userEmail) {
        setCounts({ APPEAL: 0, APPOINTMENT: 0, GRIEVANCE: 0, COMPLAINTS: 0, FEEDBACK: 0, ISSUES: 0 });
        setDashboardBannersData([]);
        setLeaderProfileImage(null);
        return;
      }

      // Leader photo
      const leaderPhoto = await fetchLeaderPhoto(userInfoData.leaderMobile, userInfoData.userEmail);
      if (leaderPhoto.success && leaderPhoto.photoUrl) {
        setLeaderProfileImage(leaderPhoto.photoUrl);
      } else {
        setLeaderProfileImage(null); // → neutral placeholder, never another person's photo
      }
      setLeaderImageLoading(false);

      // Dashboard banners
      setDashboardBannersLoading(true);
      const dashboardBanners = await fetchDashboardBanners(userInfoData.leaderMobile, userInfoData.userEmail);
      if (dashboardBanners.success && dashboardBanners.data) {
        setDashboardBannersData(dashboardBanners.data);
      } else {
        setDashboardBannersData([]);
      }
      setDashboardBannersLoading(false);

      // Counts
      const grievanceCounts = await fetchGrievanceCounts(userInfoData);
      const appointmentCount = await fetchAppointmentCount(userInfoData);
      const feedbackCounts = await fetchFeedbackCounts(userInfoData);

      setCounts({
        ...grievanceCounts,
        APPOINTMENT: appointmentCount,
        ...feedbackCounts,
      });
    } catch (error) {
      console.error('❌ Error loading dashboard data:', error);
      Alert.alert('Error', 'Failed to load dashboard data. Please try again.');
      setCounts({ APPEAL: 0, APPOINTMENT: 0, GRIEVANCE: 0, COMPLAINTS: 0, FEEDBACK: 0, ISSUES: 0 });
      setDashboardBannersData([]);
      setLeaderProfileImage(null);
    } finally {
      setLeaderImageLoading(false);
      setDashboardBannersLoading(false);
      setLoading(false);
    }
  };

  // ───────────── ADMIN: banner CRUD ─────────────
  const handleEditDashboardBanner = (item) => {
    setSelectedBanner(item);
    setEditBannerModalVisible(true);
  };

  const handleSaveDashboardBanner = async (updatedData) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const apiUrl = `${baseUrl}/api/mediacorner`;

      const formData = new FormData();
      formData.append('leader_regd_mobile_no', userInfo.leaderMobile);
      formData.append('user_email_id', userInfo.userEmail);
      formData.append('media_header', updatedData.media_header);
      formData.append('media_narration', updatedData.media_narration);
      formData.append('media_url', updatedData.media_url);
      formData.append('media_type', 'Dashboard');
      formData.append('id', updatedData.id);

      if (updatedData.media_file && updatedData.media_file.uri) {
        const fileUri = updatedData.media_file.uri;
        formData.append('media_file', {
          uri: fileUri,
          name: updatedData.media_file.fileName || fileUri.split('/').pop(),
          type: updatedData.media_file.type || 'image/jpeg',
        });
      } else {
        formData.append('media_file', null);
      }

      const result = await ApiService.authPut(apiUrl, formData, {}, true);

      if (result.success) {
        Alert.alert('✅ Success', 'Dashboard banner updated successfully');
        setEditBannerModalVisible(false);
        setSelectedBanner(null);
        loadUserInfoAndCounts();
      } else {
        throw new Error(result.message || 'Update failed');
      }
    } catch (error) {
      console.error('❌ Error updating dashboard banner:', error);
      Alert.alert('Error', error.message || 'Failed to update dashboard banner');
    }
  };

  const handleDeleteDashboardBanner = async (item) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const apiUrl = `${baseUrl}/api/mediacorner/?leader_regd_mobile_no=${userInfo.leaderMobile}&user_email_id=${encodeURIComponent(
        userInfo.userEmail
      )}&id=${item._id || item.id}`;

      const result = await ApiService.authDelete(apiUrl);

      if (result.success) {
        Alert.alert('Success', 'Dashboard banner deleted successfully');
        loadUserInfoAndCounts();
      } else {
        throw new Error(result.message || 'Delete failed');
      }
    } catch (error) {
      console.error('❌ Error deleting dashboard banner:', error);
      Alert.alert('Error', 'Failed to delete dashboard banner');
    }
  };

  const handleAddDashboardBanner = async (selectedImage) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const apiUrl = `${baseUrl}/api/mediacorner`;

      const formData = new FormData();
      formData.append('leader_regd_mobile_no', userInfo.leaderMobile);
      formData.append('user_email_id', userInfo.userEmail);
      formData.append('media_header', 'null');
      formData.append('media_narration', 'null');
      formData.append('media_url', 'null');
      formData.append('media_type', 'Dashboard');

      const fileUri = selectedImage.uri;
      formData.append('media_file', {
        uri: fileUri,
        name: selectedImage.fileName || fileUri.split('/').pop(),
        type: selectedImage.type || 'image/jpeg',
      });

      const result = await ApiService.authPost(apiUrl, formData, {}, true);

      if (result.success) {
        Alert.alert('✅ Success', 'Dashboard banner added successfully');
        setAddBannerModalVisible(false);
        loadUserInfoAndCounts();
      } else {
        throw new Error(result.message || 'Creation failed');
      }
    } catch (error) {
      console.error('❌ Error adding dashboard banner:', error);
      Alert.alert('Error', error.message || 'Failed to add dashboard banner');
    }
  };

  // ───────────── ADMIN: profile image update ─────────────
  const handleUpdateProfileImage = async (selectedImage) => {
    try {
      if (!selectedImage) {
        Alert.alert('Validation Error', 'Please select an image');
        return;
      }

      setProfileImageLoading(true);

      const baseUrl = await ConfigService.getBaseUrl();
      const apiUrl = `${baseUrl}/api/leaderimage/`;

      const currentUserInfo = await getCurrentUserRole();
      const userEmailId = currentUserInfo.loggedin_email || '';

      const formData = new FormData();
      formData.append('leader_regd_mobile_no', userInfo.leaderMobile);
      formData.append('user_email_id', userEmailId);

      const fileUri = selectedImage.uri;
      formData.append('leader_image', {
        uri: fileUri,
        name: selectedImage.fileName || fileUri.split('/').pop(),
        type: selectedImage.type || 'image/jpeg',
      });

      const result = await ApiService.authPut(apiUrl, formData, {}, true);

      if (result.success) {
        setLeaderProfileImage(null);

        Alert.alert('✅ Success', 'Profile image updated successfully', [
          {
            text: 'OK',
            onPress: async () => {
              setEditProfileImageModalVisible(false);
              setSelectedProfileImage(null);

              setTimeout(async () => {
                await loadUserInfoAndCounts();
              }, 500);
            },
          },
        ]);
      } else {
        throw new Error(result.message || 'Update failed');
      }
    } catch (error) {
      console.error('❌ Error updating profile image:', error);
      Alert.alert('Error', error.message || 'Failed to update profile image');
    } finally {
      setProfileImageLoading(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadUserInfoAndCounts();
    setRefreshing(false);
  };

  const handleGridItemPress = (type) => {
    navigation.navigate('Samvad', { initialTab: type, initialSubTab: 'PREVIEW' });
  };

  const renderGridItem = (title, count, onPress) => (
    <TouchableOpacity key={title} style={styles.gridItem} onPress={onPress} activeOpacity={0.7}>
      <TranslatableText style={[styles.gridTitle, { fontSize: fontSize }]}>{title}</TranslatableText>
      {loading ? (
        <ActivityIndicator size="small" color="#e16e2b" />
      ) : (
        <Text style={styles.gridCount}>{count}</Text>
      )}
    </TouchableOpacity>
  );

  const startAutoScroll = () => {
    autoScrollInterval.current = setInterval(() => {
      setCurrentBannerIndex((prevIndex) => {
        const nextIndex = (prevIndex + 1) % dashboardBannersData.length;
        if (scrollViewRef.current) {
          scrollViewRef.current.scrollTo({ x: nextIndex * (330 + 15), animated: true });
        }
        return nextIndex;
      });
    }, 3000);
  };

  const renderDashboardBannerGallery = () => {
    if (dashboardBannersLoading) {
      return (
        <View style={styles.dashboardBannerContainer}>
          <View style={styles.dashboardBannerLoadingState}>
            <ActivityIndicator size="large" color="#e16e2b" />
            <Text style={styles.loadingText}>Loading dashboard banners...</Text>
          </View>
        </View>
      );
    }

    const showAddButton = isAdmin;

    return (
      <>
        <View style={styles.dashboardBannerContainer}>
          <ScrollView
            ref={scrollViewRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dashboardBannerScrollContent}
            scrollEnabled={isAdmin}
            onScrollBeginDrag={() => {
              if (!isAdmin && autoScrollInterval.current) {
                clearInterval(autoScrollInterval.current);
              }
            }}
            onScrollEndDrag={() => {
              if (!isAdmin && dashboardBannersData && dashboardBannersData.length > 1) {
                setTimeout(startAutoScroll, 5000);
              }
            }}
          >
            {dashboardBannersData &&
              Array.isArray(dashboardBannersData) &&
              dashboardBannersData.map((item, index) => {
                if (!item || !item.media_file) {
                  return null;
                }

                return (
                  <DashboardBannerImage
                    key={item._id || item.id || `dashboard-banner-${index}`}
                    item={item}
                    index={index}
                    memberId={userInfo.leaderMobile}
                    onEdit={handleEditDashboardBanner}
                    onDelete={handleDeleteDashboardBanner}
                    isAdmin={isAdmin}
                  />
                );
              })}

            {showAddButton && (
              <TouchableOpacity
                style={styles.dashboardBannerAddButton}
                onPress={() => setAddBannerModalVisible(true)}
                activeOpacity={0.7}
              >
                <View style={styles.dashboardBannerAddContent}>
                  <Icon name="add-circle" size={48} color="#e16e2b" />
                  <Text style={styles.dashboardBannerAddText}>
                    {dashboardBannersData.length === 0 ? 'Add Banner' : 'Add New'}
                  </Text>
                </View>
              </TouchableOpacity>
            )}
          </ScrollView>

          {!isAdmin && dashboardBannersData && dashboardBannersData.length > 1 && (
            <View style={styles.paginationDots}>
              {dashboardBannersData.map((_, index) => (
                <View
                  key={`dot-${index}`}
                  style={[styles.paginationDot, index === currentBannerIndex && styles.paginationDotActive]}
                />
              ))}
            </View>
          )}
        </View>

        {isAdmin && (
          <EditDashboardBannerModal
            visible={editBannerModalVisible}
            item={selectedBanner}
            onClose={() => {
              setEditBannerModalVisible(false);
              setSelectedBanner(null);
            }}
            onSave={handleSaveDashboardBanner}
          />
        )}

        {isAdmin && (
          <AddDashboardBannerModal
            visible={addBannerModalVisible}
            onClose={() => setAddBannerModalVisible(false)}
            onSave={handleAddDashboardBanner}
          />
        )}

        {isAdmin && renderProfileImageEditModal()}
      </>
    );
  };

  const closeProfileImageModal = () => {
    setEditProfileImageModalVisible(false);
    setSelectedProfileImage(null);
  };

  const renderProfileImageEditModal = () => (
    <Modal
      visible={editProfileImageModalVisible}
      transparent
      animationType="fade"
      onRequestClose={closeProfileImageModal}
    >
      <View style={styles.profileImageModalOverlay}>
        <View style={styles.profileImageModalCard}>
          {/* Header */}
          <View style={styles.profileImageModalHeader}>
            <View style={styles.profileImageHeaderContent}>
              <View style={styles.profileImageIconContainer}>
                <Icon name="account-circle" size={24} color="#e16e2b" />
              </View>
              <View style={styles.profileImageTitleContainer}>
                <Text style={styles.profileImageModalTitle}>Update Profile Photo</Text>
                <Text style={styles.profileImageModalSubtitle}>Choose a new profile picture</Text>
              </View>
            </View>
            <TouchableOpacity onPress={closeProfileImageModal} style={styles.profileImageCloseButton}>
              <Icon name="close" size={20} color="#7f8c8d" />
            </TouchableOpacity>
          </View>

          {/* Body */}
          <View style={styles.profileImageModalBody}>
            {/* Current */}
            <View style={styles.profileImageSection}>
              <Text style={styles.profileImageSectionLabel}>Current Photo</Text>
              <View style={styles.profileImagePreviewContainer}>
                {leaderProfileImage ? (
                  <Image
                    source={{ uri: leaderProfileImage.split('?')[0] }}
                    style={styles.profileImagePreview}
                    resizeMode="cover"
                  />
                ) : (
                  <ProfilePlaceholder size={114} />
                )}
                {leaderProfileImage && (
                  <View style={styles.profileImageBadge}>
                    <Icon name="check-circle" size={16} color="#27ae60" />
                  </View>
                )}
              </View>
            </View>

            <View style={styles.profileImageArrowContainer}>
              <Icon name="arrow-forward" size={24} color="#e16e2b" />
            </View>

            {/* New */}
            <View style={styles.profileImageSection}>
              <Text style={styles.profileImageSectionLabel}>
                {selectedProfileImage ? 'New Photo' : 'Select New'}
              </Text>
              <TouchableOpacity
                style={styles.profileImagePreviewContainer}
                onPress={() => {
                  const options = { mediaType: 'photo', quality: 0.8, maxWidth: 1024, maxHeight: 1024 };

                  launchImageLibrary(options, (response) => {
                    if (response.didCancel) {
                      console.log('User cancelled image picker');
                    } else if (response.errorCode) {
                      Alert.alert('Error', response.errorMessage);
                    } else if (response.assets && response.assets[0]) {
                      setSelectedProfileImage(response.assets[0]);
                    }
                  });
                }}
                activeOpacity={0.7}
              >
                {selectedProfileImage ? (
                  <>
                    <Image
                      source={{ uri: selectedProfileImage.uri }}
                      style={styles.profileImagePreview}
                      resizeMode="cover"
                    />
                    <View style={styles.profileImageNewBadge}>
                      <Text style={styles.profileImageNewBadgeText}>NEW</Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.profileImagePlaceholder}>
                    <Icon name="add-a-photo" size={32} color="#e16e2b" />
                    <Text style={styles.profileImagePlaceholderText}>Tap to Choose</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>

          {selectedProfileImage && (
            <View style={styles.profileImageInfoBox}>
              <Icon name="info" size={16} color="#3498db" />
              <Text style={styles.profileImageInfoText}>
                {selectedProfileImage.fileName || 'Image selected'} •{' '}
                {((selectedProfileImage.fileSize || 0) / 1024).toFixed(0)} KB
              </Text>
            </View>
          )}

          <View style={styles.profileImageTips}>
            <Text style={styles.profileImageTipsTitle}>📸 Photo Tips:</Text>
            <Text style={styles.profileImageTipItem}>• Use a clear, well-lit photo</Text>
            <Text style={styles.profileImageTipItem}>• Face should be clearly visible</Text>
            <Text style={styles.profileImageTipItem}>• Square format works best</Text>
          </View>

          <View style={styles.profileImageModalFooter}>
            <TouchableOpacity
              style={styles.profileImageCancelButton}
              onPress={closeProfileImageModal}
              disabled={profileImageLoading}
            >
              <Icon name="close" size={18} color="#7f8c8d" />
              <Text style={styles.profileImageCancelButtonText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.profileImageSaveButton,
                (!selectedProfileImage || profileImageLoading) && styles.profileImageSaveButtonDisabled,
              ]}
              onPress={() => handleUpdateProfileImage(selectedProfileImage)}
              disabled={profileImageLoading || !selectedProfileImage}
              activeOpacity={0.8}
            >
              {profileImageLoading ? (
                <>
                  <ActivityIndicator color="#fff" size="small" />
                  <Text style={styles.profileImageSaveButtonText}>Uploading...</Text>
                </>
              ) : (
                <>
                  <Icon name="cloud-upload" size={18} color="#fff" />
                  <Text style={styles.profileImageSaveButtonText}>
                    {selectedProfileImage ? 'Update Photo' : 'Select Photo'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );

  return (
    <>
      {isTranslating && (
        <View style={styles.translationLoadingBar}>
          <ActivityIndicator size="small" color="#e16e2b" />
          <Text style={styles.translationLoadingText}>Translating...</Text>
        </View>
      )}

      <ScrollView
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Header Section */}
        <View style={styles.header}>
          <View style={styles.profileImageContainer}>
            {leaderImageLoading ? (
              <View style={styles.profileImageLoadingContainer}>
                <ActivityIndicator size="small" color="#e16e2b" />
              </View>
            ) : (
              <>
                {leaderProfileImage ? (
                  <Image
                    source={{ uri: leaderProfileImage }}
                    style={styles.profileImage}
                    onError={() => setLeaderProfileImage(null)}
                  />
                ) : (
                  <ProfilePlaceholder size={120} />
                )}

                {isAdmin && (
                  <TouchableOpacity
                    style={styles.profileImageEditButton}
                    onPress={() => setEditProfileImageModalVisible(true)}
                    activeOpacity={0.7}
                  >
                    <Icon name="edit" size={14} color="#fff" />
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>

          <TranslatableText style={[styles.name, { fontSize: fontSize + 12 }]}>
            Dr. Laxmi Prasad Sharma
          </TranslatableText>
          <TranslatableText style={[styles.degree, { fontSize: fontSize }]}>
            National Informatics Centre (NIC)
          </TranslatableText>

          <View style={styles.positionCard}>
            <TranslatableText style={[styles.position, { fontSize: fontSize }]}>
              Deputy Director General & Head of Group
            </TranslatableText>
            <TranslatableText style={[styles.constituency, { fontSize: fontSize - 2 }]}>
              Ministry of Communication and Information Technology, Government of India
            </TranslatableText>
            <TranslatableText style={[styles.constituency, { fontSize: fontSize - 2 }]}>
              Coal · MNRE · MoPNG Informatics Divisions
            </TranslatableText>
          </View>
        </View>

        {renderDashboardBannerGallery()}

        {/* Dashboard Action Boxes */}
        <View style={styles.gridContainer}>
          <View style={styles.row}>
            {renderGridItem('APPEAL', counts.APPEAL, () => handleGridItemPress('APPEAL'))}
            {renderGridItem('APPOINTMENT', counts.APPOINTMENT, () => handleGridItemPress('APPOINTMENT'))}
          </View>

          <View style={styles.row}>
            {renderGridItem('GRIEVANCE', counts.GRIEVANCE, () => handleGridItemPress('GRIEVANCE'))}
            {renderGridItem('COMPLAINTS', counts.COMPLAINTS, () => handleGridItemPress('COMPLAINTS'))}
          </View>

          <View style={styles.row}>
            {renderGridItem('FEEDBACK', counts.FEEDBACK, () => navigation.navigate('Feedback'))}
            {renderGridItem('ISSUES', counts.ISSUES, () => navigation.navigate('Feedback'))}
          </View>
        </View>
      </ScrollView>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },

  // Header
  header: {
    backgroundColor: '#e16e2b',
    paddingTop: 40,
    paddingBottom: 30,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderBottomLeftRadius: 25,
    borderBottomRightRadius: 25,
  },
  profileImageContainer: {
    width: 130,
    height: 130,
    borderRadius: 65,
    padding: 5,
    backgroundColor: '#fff',
    marginBottom: 15,
  },
  profileImage: {
    width: 120,
    height: 120,
    borderRadius: 60,
  },
  name: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 5,
  },
  degree: {
    fontSize: 16,
    color: '#ecf0f1',
    marginBottom: 15,
    textAlign: 'center',
  },
  positionCard: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 15,
    alignItems: 'center',
  },
  position: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#fff',
    textAlign: 'center',
  },
  constituency: {
    fontSize: 14,
    color: '#ecf0f1',
    marginTop: 2,
    textAlign: 'center',
  },

  // Grid
  gridContainer: {
    padding: 20,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  gridItem: {
    flex: 1,
    backgroundColor: '#f8f9fa',
    marginHorizontal: 5,
    paddingVertical: 25,
    borderRadius: 15,
    alignItems: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    borderLeftWidth: 4,
    borderLeftColor: '#e16e2b',
  },
  gridTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 12,
    textAlign: 'center',
  },
  gridCount: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#e16e2b',
  },

  // Banner gallery
  dashboardBannerContainer: {
    paddingVertical: 15,
    paddingLeft: 15,
    backgroundColor: '#fff',
    marginBottom: 20,
  },
  dashboardBannerScrollContent: {
    paddingRight: 15,
    paddingBottom: 5,
  },
  dashboardBannerLoadingState: {
    height: 180,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dashboardMediaItem: {
    width: 330,
    height: 180,
    marginRight: 15,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    position: 'relative',
  },
  dashboardMediaImage: { width: '100%', height: '100%' },
  dashboardMediaLoadingContainer: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f0f0f0',
  },
  dashboardMediaErrorContainer: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#ffebee',
  },
  dashboardMediaErrorIcon: { fontSize: 40, marginBottom: 8 },
  dashboardMediaErrorText: { color: '#c62828', fontSize: 14, textAlign: 'center' },
  dashboardMediaMenuButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  dashboardMediaMenuIcon: {
    fontSize: 18,
    color: '#2c3e50',
    fontWeight: 'bold',
    lineHeight: 18,
  },
  dashboardBannerAddButton: {
    width: 330,
    height: 180,
    marginRight: 15,
    borderRadius: 12,
    backgroundColor: '#f8f9fa',
    borderWidth: 2,
    borderColor: '#e16e2b',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dashboardBannerAddContent: {
    alignItems: 'center',
  },
  dashboardBannerAddText: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: '600',
    color: '#e16e2b',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 14,
    color: '#7f8c8d',
  },
  paginationDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 8,
  },
  paginationDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#d1d5db',
  },
  paginationDotActive: {
    width: 24,
    backgroundColor: '#e16e2b',
  },

  // Dropdown menu
  dropdownOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.1)' },
  dropdownMenu: {
    position: 'absolute',
    backgroundColor: '#ffffff',
    borderRadius: 8,
    minWidth: 120,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    paddingVertical: 4,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  dropdownItemIcon: { fontSize: 16, marginRight: 12 },
  dropdownItemText: { fontSize: 15, color: '#2c3e50', fontWeight: '500' },
  dropdownDeleteItem: {},
  dropdownDeleteText: { color: '#e74c3c', fontWeight: '600' },
  dropdownSeparator: {
    height: 1,
    backgroundColor: '#ecf0f1',
    marginHorizontal: 8,
  },

  // Banner modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    width: '90%',
    maxHeight: '80%',
    backgroundColor: '#fff',
    borderRadius: 12,
    overflow: 'hidden',
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    backgroundColor: '#f8f9fa',
  },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#2c3e50' },
  closeButton: { fontSize: 28, color: '#7f8c8d', fontWeight: '300' },
  modalContent: { padding: 20, maxHeight: 400 },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#34495e',
    marginBottom: 8,
    marginTop: 10,
  },
  imagePickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e16e2b',
    borderRadius: 8,
    padding: 15,
    backgroundColor: '#fff5f0',
    marginBottom: 10,
  },
  imagePickerText: {
    fontSize: 14,
    color: '#e16e2b',
    fontWeight: '600',
    marginLeft: 10,
  },
  selectedImagePreview: {
    marginTop: 10,
    alignItems: 'center',
    backgroundColor: '#f9f9f9',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  previewImage: {
    width: 200,
    height: 150,
    borderRadius: 8,
    marginBottom: 8,
  },
  imageInfoText: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
  },
  modalFooter: {
    flexDirection: 'row',
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    gap: 10,
    backgroundColor: '#f8f9fa',
  },
  modalButton: {
    flex: 1,
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  cancelButton: {
    backgroundColor: '#ecf0f1',
    borderWidth: 1,
    borderColor: '#bdc3c7',
  },
  cancelButtonText: { color: '#7f8c8d', fontSize: 16, fontWeight: '600' },
  saveButton: {
    backgroundColor: '#e16e2b',
    elevation: 2,
  },
  saveButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },

  // Profile image
  profileImageLoadingContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileImageEditButton: {
    position: 'absolute',
    bottom: 5,
    right: 5,
    backgroundColor: '#e16e2b',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
  },
  profileImageModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  profileImageModalCard: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: '#ffffff',
    borderRadius: 20,
    overflow: 'hidden',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
  },
  profileImageModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    backgroundColor: '#f8f9fa',
    borderBottomWidth: 1,
    borderBottomColor: '#e9ecef',
  },
  profileImageHeaderContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  profileImageIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#fff5f0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  profileImageTitleContainer: {
    flex: 1,
  },
  profileImageModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 2,
  },
  profileImageModalSubtitle: {
    fontSize: 13,
    color: '#7f8c8d',
  },
  profileImageCloseButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#ecf0f1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileImageModalBody: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 30,
    backgroundColor: '#ffffff',
  },
  profileImageSection: {
    flex: 1,
    alignItems: 'center',
  },
  profileImageSectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#7f8c8d',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  profileImagePreviewContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: '#e9ecef',
    backgroundColor: '#f8f9fa',
    position: 'relative',
  },
  profileImagePreview: {
    width: '100%',
    height: '100%',
  },
  profileImageBadge: {
    position: 'absolute',
    bottom: 5,
    right: 5,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 2,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  profileImageNewBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    backgroundColor: '#e16e2b',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  profileImageNewBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#ffffff',
    letterSpacing: 0.5,
  },
  profileImagePlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
  },
  profileImagePlaceholderText: {
    fontSize: 12,
    color: '#e16e2b',
    fontWeight: '600',
    marginTop: 8,
  },
  profileImageArrowContainer: {
    paddingHorizontal: 15,
  },
  profileImageInfoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e3f2fd',
    marginHorizontal: 20,
    marginBottom: 15,
    padding: 12,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#3498db',
  },
  profileImageInfoText: {
    fontSize: 12,
    color: '#2c3e50',
    marginLeft: 8,
    flex: 1,
  },
  profileImageTips: {
    backgroundColor: '#fff5f0',
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 15,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#e16e2b',
  },
  profileImageTipsTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 8,
  },
  profileImageTipItem: {
    fontSize: 12,
    color: '#5a6c7d',
    marginBottom: 4,
    paddingLeft: 5,
  },
  profileImageModalFooter: {
    flexDirection: 'row',
    padding: 20,
    gap: 12,
    backgroundColor: '#f8f9fa',
    borderTopWidth: 1,
    borderTopColor: '#e9ecef',
  },
  profileImageCancelButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#ecf0f1',
    gap: 8,
  },
  profileImageCancelButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#7f8c8d',
  },
  profileImageSaveButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#e16e2b',
    gap: 8,
    elevation: 2,
    shadowColor: '#e16e2b',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  profileImageSaveButtonDisabled: {
    backgroundColor: '#bdc3c7',
    elevation: 0,
  },
  profileImageSaveButtonText: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#ffffff',
  },

  // Translation bar
  translationLoadingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff3cd',
    paddingVertical: 8,
    paddingHorizontal: 15,
    gap: 10,
  },
  translationLoadingText: {
    fontSize: 14,
    color: '#856404',
    fontWeight: '500',
  },
});

export default DashboardScreen;