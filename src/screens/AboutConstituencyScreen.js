import React, { useState, useEffect, useCallback, useLayoutEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  TextInput,
  RefreshControl,
} from 'react-native';
import Video from 'react-native-video';
import EncryptedStorage from 'react-native-encrypted-storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { launchImageLibrary } from 'react-native-image-picker';
import ConfigService from '../services/ConfigService';
import ApiService from '../services/ApiService';
import { getCurrentUserRole, checkIfCurrentUserIsAdmin } from '../../App';

// ✅ Achievements uses the media corner API with media_type = AS
const MEDIA_TYPE = 'AS';

// ---------------------------------------------------------------------------
// Three dot menu
// ---------------------------------------------------------------------------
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
          <TouchableOpacity style={styles.dropdownItem} onPress={onDelete} activeOpacity={0.7}>
            <Text style={styles.dropdownItemIcon}>🗑️</Text>
            <Text style={[styles.dropdownItemText, styles.dropdownDeleteText]}>Delete</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Add modal
// ---------------------------------------------------------------------------
const AddMediaModal = ({ visible, onClose, onSave, regdMobileNo }) => {
  const [header, setHeader] = useState('');
  const [narration, setNarration] = useState('');
  const [url, setUrl] = useState('');
  const [selectedImage, setSelectedImage] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setHeader('');
      setNarration('');
      setUrl('');
      setSelectedImage(null);
    }
  }, [visible]);

  const handlePickImage = () => {
    launchImageLibrary(
      { mediaType: 'photo', quality: 0.8, maxWidth: 1920, maxHeight: 1080 },
      (response) => {
        if (response.didCancel) return;
        if (response.errorCode) {
          Alert.alert('Error', response.errorMessage);
        } else if (response.assets && response.assets[0]) {
          setSelectedImage(response.assets[0]);
        }
      }
    );
  };

  const handleSave = async () => {
    if (!header.trim()) {
      Alert.alert('Validation Error', 'Please enter a header');
      return;
    }
    if (!selectedImage) {
      Alert.alert('Validation Error', 'Please select an image');
      return;
    }

    setSaving(true);
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const apiUrl = `${baseUrl}/api/mediacorner`;

      const currentUserInfo = await getCurrentUserRole();
      const freshEmail = currentUserInfo.loggedin_email || '';

      const formData = new FormData();
      formData.append('leader_regd_mobile_no', regdMobileNo);
      formData.append('user_email_id', freshEmail);
      formData.append('media_header', header);
      formData.append('media_narration', narration);
      formData.append('media_url', url);
      formData.append('media_type', MEDIA_TYPE);

      const fileUri = selectedImage.uri;
      const fileName = selectedImage.fileName || fileUri.split('/').pop();
      const fileType = selectedImage.type || 'image/jpeg';
      formData.append('media_file', { uri: fileUri, name: fileName, type: fileType });

      const result = await ApiService.authPost(apiUrl, formData, {}, true);

      if (result.success) {
        Alert.alert('✅ Success', 'Achievement added successfully');
        onSave();
        onClose();
      } else {
        throw new Error(result.message || 'Creation failed');
      }
    } catch (error) {
      console.error('❌ Error creating achievement:', error);
      Alert.alert('Error', error.message || 'Failed to add achievement');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add Achievement</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.closeButton}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalContent} showsVerticalScrollIndicator={false}>
            <Text style={styles.label}>Header *</Text>
            <TextInput
              style={styles.input}
              value={header}
              onChangeText={setHeader}
              placeholder="Enter header"
              placeholderTextColor="#999"
            />

            <Text style={styles.label}>Description</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={narration}
              onChangeText={setNarration}
              placeholder="Enter description"
              placeholderTextColor="#999"
              multiline
              numberOfLines={4}
            />

            <Text style={styles.label}>URL</Text>
            <TextInput
              style={styles.input}
              value={url}
              onChangeText={setUrl}
              placeholder="Enter URL (optional)"
              placeholderTextColor="#999"
              autoCapitalize="none"
            />

            <Text style={styles.label}>Image File *</Text>
            <TouchableOpacity style={styles.imagePickerButton} onPress={handlePickImage}>
              <Text style={styles.imagePickerIcon}>📷</Text>
              <Text style={styles.imagePickerText}>
                {selectedImage ? 'Change Image' : 'Choose Image'}
              </Text>
            </TouchableOpacity>

            {selectedImage && (
              <View style={styles.selectedImagePreview}>
                <Image
                  source={{ uri: selectedImage.uri }}
                  style={styles.previewImage}
                  resizeMode="cover"
                />
                <Text style={styles.imageInfoText}>
                  {selectedImage.fileName || 'Image selected'}
                </Text>
                <TouchableOpacity
                  style={styles.removeImageButton}
                  onPress={() => setSelectedImage(null)}
                >
                  <Text style={styles.removeImageText}>✕ Remove</Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={[styles.modalButton, styles.cancelButton]}
              onPress={onClose}
            >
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
                <Text style={styles.saveButtonText}>Create</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Edit modal
// ---------------------------------------------------------------------------
const EditMediaModal = ({ visible, item, onClose, onSave }) => {
  const [header, setHeader] = useState('');
  const [narration, setNarration] = useState('');
  const [url, setUrl] = useState('');
  const [selectedImage, setSelectedImage] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (item) {
      setHeader(item.media_header || '');
      setNarration(item.media_narration || '');
      setUrl(item.media_url || '');
      setSelectedImage(null);
    }
  }, [item]);

  const handlePickImage = () => {
    launchImageLibrary(
      { mediaType: 'photo', quality: 0.8, maxWidth: 1920, maxHeight: 1080 },
      (response) => {
        if (response.didCancel) return;
        if (response.errorCode) {
          Alert.alert('Error', response.errorMessage);
        } else if (response.assets && response.assets[0]) {
          setSelectedImage(response.assets[0]);
        }
      }
    );
  };

  const handleSave = async () => {
    if (!header.trim()) {
      Alert.alert('Validation Error', 'Please enter a header');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: item._id || item.id,
        media_header: header,
        media_narration: narration,
        media_url: url,
        media_type: MEDIA_TYPE,
        media_file: selectedImage,
      });
      onClose();
    } catch (error) {
      Alert.alert('Error', 'Failed to update achievement');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Edit Achievement</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.closeButton}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalContent} showsVerticalScrollIndicator={false}>
            <Text style={styles.label}>Header *</Text>
            <TextInput
              style={styles.input}
              value={header}
              onChangeText={setHeader}
              placeholder="Enter header"
              placeholderTextColor="#999"
            />

            <Text style={styles.label}>Description</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={narration}
              onChangeText={setNarration}
              placeholder="Enter description"
              placeholderTextColor="#999"
              multiline
              numberOfLines={4}
            />

            <Text style={styles.label}>URL</Text>
            <TextInput
              style={styles.input}
              value={url}
              onChangeText={setUrl}
              placeholder="Enter URL"
              placeholderTextColor="#999"
              autoCapitalize="none"
            />

            <Text style={styles.label}>Update Image (Optional)</Text>
            <TouchableOpacity style={styles.imagePickerButton} onPress={handlePickImage}>
              <Text style={styles.imagePickerIcon}>📷</Text>
              <Text style={styles.imagePickerText}>
                {selectedImage ? 'Change Image' : 'Choose New Image'}
              </Text>
            </TouchableOpacity>

            {selectedImage && (
              <View style={styles.selectedImagePreview}>
                <Image
                  source={{ uri: selectedImage.uri }}
                  style={styles.previewImage}
                  resizeMode="cover"
                />
                <Text style={styles.imageInfoText}>
                  {selectedImage.fileName || 'New image selected'}
                </Text>
                <TouchableOpacity
                  style={styles.removeImageButton}
                  onPress={() => setSelectedImage(null)}
                >
                  <Text style={styles.removeImageText}>✕ Remove</Text>
                </TouchableOpacity>
              </View>
            )}

            {!selectedImage && item?.media_file && (
              <View style={styles.currentImageInfo}>
                <Text style={styles.currentImageText}>
                  Current image will be kept if no new image is selected
                </Text>
              </View>
            )}
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={[styles.modalButton, styles.cancelButton]}
              onPress={onClose}
            >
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
                <Text style={styles.saveButtonText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// FAB
// ---------------------------------------------------------------------------
const AddMediaFAB = ({ onPress, visible }) => {
  if (!visible) return null;
  return (
    <TouchableOpacity style={styles.fab} onPress={onPress} activeOpacity={0.8}>
      <Text style={styles.fabIcon}>+</Text>
    </TouchableOpacity>
  );
};

// ---------------------------------------------------------------------------
// Single achievement card
// ---------------------------------------------------------------------------
const MediaItem = React.memo(
  ({ item, regdMobileNo, userEmail, isAdmin, onEdit, onDelete }) => {
    const [mediaUri, setMediaUri] = useState(null);
    const [mediaLoading, setMediaLoading] = useState(false);
    const [mediaError, setMediaError] = useState(false);
    const [menuVisible, setMenuVisible] = useState(false);
    const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0 });
    const [isVideo, setIsVideo] = useState(false);
    const [videoPaused, setVideoPaused] = useState(true);

    useEffect(() => {
      let mounted = true;

      const loadMedia = async () => {
        if (!item.media_file || item.media_file.trim() === '') {
          if (mounted) setMediaError(true);
          return;
        }

        setMediaLoading(true);
        setMediaError(false);

        try {
          let mediaUrl = item.media_file;

          const videoExtensions = ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.3gp', '.m4v', '.flv'];
          const isVideoFile = videoExtensions.some((ext) =>
            mediaUrl.toLowerCase().includes(ext)
          );
          setIsVideo(isVideoFile);

          const baseUrl = await ConfigService.getBaseUrl();

          if (mediaUrl.startsWith('http://') || mediaUrl.startsWith('https://')) {
            if (mediaUrl.includes('ngrok-free.app:')) {
              mediaUrl = mediaUrl.replace(/:(\d+)\//, '/');
            }
            if (mediaUrl.includes('localhost')) {
              mediaUrl = mediaUrl.replace(/http:\/\/localhost:\d+/, baseUrl);
            }
          } else {
            const cleanMediaFile = mediaUrl.replace(/^[\\\/]+/, '').replace(/\\/g, '/');
            const encodedMediaFile = encodeURIComponent(cleanMediaFile);
            const encodedEmail = encodeURIComponent(userEmail);
            mediaUrl = `${baseUrl}/api/mediacorner/asset/?leader_regd_mobile_no=${regdMobileNo}&user_email_id=${encodedEmail}&media_file=${encodedMediaFile}`;
          }

          if (isVideoFile) {
            if (mounted) {
              setMediaUri(mediaUrl);
              setMediaLoading(false);
            }
            return;
          }

          const appKey = await EncryptedStorage.getItem('APP_KEY');
          const accessToken = await EncryptedStorage.getItem('accessToken');

          const response = await fetch(mediaUrl, {
            method: 'GET',
            headers: {
              'x-app-key': appKey || '',
              Authorization: `Bearer ${accessToken || ''}`,
              'ngrok-skip-browser-warning': 'true',
              Accept: 'image/*',
            },
          });

          if (!response.ok) throw new Error(`HTTP ${response.status}`);

          const blob = await response.blob();
          const reader = new FileReader();

          reader.onloadend = () => {
            if (mounted) {
              setMediaUri(reader.result);
              setMediaError(false);
              setMediaLoading(false);
            }
          };
          reader.onerror = () => {
            if (mounted) {
              setMediaError(true);
              setMediaLoading(false);
            }
          };
          reader.readAsDataURL(blob);
        } catch (error) {
          console.error('❌ Error loading achievement media:', error);
          if (mounted) {
            setMediaError(true);
            setMediaLoading(false);
          }
        }
      };

      loadMedia();
      return () => {
        mounted = false;
      };
    }, [item.media_file, regdMobileNo, userEmail]);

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
      Alert.alert('Delete Achievement', 'Are you sure you want to delete this item?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Yes', onPress: () => onDelete(item), style: 'destructive' },
      ]);
    };

    return (
      <View style={styles.postItem}>
        <View style={styles.postHeader}>
          <View style={styles.postHeaderContent}>
            {item.media_header && <Text style={styles.postTitle}>{item.media_header}</Text>}
            {item.created_at && (
              <Text style={styles.postDate}>
                {new Date(item.created_at).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })}
              </Text>
            )}
          </View>

          {isAdmin && (
            <TouchableOpacity
              style={styles.actionButton}
              onPress={handleMenuPress}
              activeOpacity={0.7}
            >
              <Text style={styles.actionButtonText}>⋮</Text>
            </TouchableOpacity>
          )}
        </View>

        {isAdmin && (
          <ThreeDotMenu
            visible={menuVisible}
            position={menuPosition}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onDismiss={() => setMenuVisible(false)}
          />
        )}

        {mediaLoading && (
          <View style={[styles.postImage, styles.imageLoadingContainer]}>
            <ActivityIndicator size="large" color="#f56c3aff" />
            <Text style={styles.loadingText}>
              {isVideo ? 'Loading video...' : 'Loading image...'}
            </Text>
          </View>
        )}

        {!mediaLoading && mediaUri && !mediaError && isVideo && (
          <View style={styles.videoContainer}>
            <Video
              source={{ uri: mediaUri }}
              style={styles.postVideoPlayer}
              resizeMode="contain"
              paused={videoPaused}
              controls={false}
              repeat={false}
              onError={() => setMediaError(true)}
            />
            <TouchableOpacity
              style={styles.videoOverlay}
              onPress={() => setVideoPaused(!videoPaused)}
              activeOpacity={0.8}
            >
              {videoPaused && (
                <View style={styles.playButton}>
                  <Text style={styles.playIcon}>▶</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        )}

        {!mediaLoading && mediaUri && !mediaError && !isVideo && (
          <Image
            source={{ uri: mediaUri }}
            style={styles.postImage}
            resizeMode="cover"
            onError={() => setMediaError(true)}
          />
        )}

        {!mediaLoading && (mediaError || !mediaUri) && item.media_file && (
          <View style={[styles.postImage, styles.imageErrorContainer]}>
            <Text style={styles.imageErrorIcon}>{isVideo ? '🎥' : '📷'}</Text>
            <Text style={styles.imageErrorText}>
              {isVideo ? 'Video not available' : 'Image not available'}
            </Text>
          </View>
        )}

        {!item.media_file && (
          <View style={[styles.postImage, styles.imageErrorContainer]}>
            <Text style={styles.imageErrorIcon}>🖼️</Text>
            <Text style={styles.imageErrorText}>No media attached</Text>
          </View>
        )}

        {item.media_narration && <Text style={styles.postText}>{item.media_narration}</Text>}

        {item.media_url && (
          <TouchableOpacity
            style={styles.linkButton}
            onPress={() =>
              Linking.openURL(item.media_url).catch(() =>
                Alert.alert('Error', 'Could not open the link')
              )
            }
          >
            <Text style={styles.linkText}>View More</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }
);

// ---------------------------------------------------------------------------
// MAIN SCREEN
// ---------------------------------------------------------------------------
const AboutConstituencyScreen = ({ navigation }) => {
  // ✅ Route name stays 'AboutConstituency'; header title shows 'Achievements'
  useLayoutEffect(() => {
    navigation?.setOptions?.({ title: 'Achievements' });
  }, [navigation]);

  const [mediaData, setMediaData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [regdMobileNo, setRegdMobileNo] = useState(null);
  const [userEmail, setUserEmail] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [addModalVisible, setAddModalVisible] = useState(false);

  const checkUserRoleAndPermissions = async () => {
    try {
      const currentUserInfo = await getCurrentUserRole();
      const adminCheck = await checkIfCurrentUserIsAdmin();
      // most restrictive check
      setIsAdmin(!!(currentUserInfo.isAdmin && adminCheck.isAdmin));
    } catch (err) {
      console.error('❌ Error checking user permissions', err);
      setIsAdmin(false);
    }
  };

  const initializeUserData = async () => {
    try {
      setRegdMobileNo(null);
      setUserEmail(null);

      const appOwnerInfoStr = await EncryptedStorage.getItem('AppOwnerInfo');
      let mobile = '';
      let email = '';

      if (appOwnerInfoStr) {
        const appOwnerInfo = JSON.parse(appOwnerInfoStr);

        const mobileFields = [
          'mobile_no', 'mobile', 'phone', 'mobileNo', 'regdMobileNo',
          'client_mobile', 'contact_number', 'phoneNumber',
        ];
        for (const field of mobileFields) {
          if (appOwnerInfo[field]) {
            mobile = String(appOwnerInfo[field]).trim();
            break;
          }
        }

        const emailFields = [
          'email', 'emailid', 'email_id', 'user_email', 'user_email_id',
          'owner_email', 'emailAddress',
        ];
        for (const field of emailFields) {
          if (appOwnerInfo[field] && String(appOwnerInfo[field]).includes('@')) {
            email = String(appOwnerInfo[field]).trim().toLowerCase();
            break;
          }
        }
      }

      if (!mobile) {
        mobile = (await EncryptedStorage.getItem('OWNER_MOBILE')) || '7702000725';
      }
      if (!email) {
        email =
          (await AsyncStorage.getItem('userEmail')) ||
          (await AsyncStorage.getItem('user_email_id')) ||
          'sanjay.jaiswal@gmail.com';
      }

      setRegdMobileNo(mobile);
      setUserEmail(email);
    } catch (err) {
      console.error('❌ Error initializing user data:', err);
      setRegdMobileNo('7702000725');
      setUserEmail('sanjay.jaiswal@gmail.com');
    }
  };

  useEffect(() => {
    const init = async () => {
      await checkUserRoleAndPermissions();
      await initializeUserData();
    };
    init();
  }, []);

  // ✅ GET /api/mediacorner/?...&media_type=AS
  const fetchMediaData = useCallback(async () => {
    if (!regdMobileNo) return;

    setLoading(true);
    setError(null);

    try {
      const currentUserInfo = await getCurrentUserRole();
      const freshEmail = currentUserInfo.loggedin_email || userEmail || '';

      const baseUrl = await ConfigService.getBaseUrl();
      const apiUrl = `${baseUrl}/api/mediacorner/?leader_regd_mobile_no=${regdMobileNo}&user_email_id=${encodeURIComponent(
        freshEmail
      )}&media_type=${MEDIA_TYPE}`;

      const result = await ApiService.authGet(apiUrl);

      if (result.success && result.data) {
        let items = [];
        if (Array.isArray(result.data)) {
          items = result.data;
        } else if (Array.isArray(result.data.media_items)) {
          items = result.data.media_items;
        } else if (Array.isArray(result.data.items)) {
          items = result.data.items;
        }
        setMediaData(items);
      } else {
        setMediaData([]);
      }
    } catch (err) {
      console.error('❌ Error fetching achievements:', err);
      setError(err.message || 'Failed to load achievements');
    } finally {
      setLoading(false);
    }
  }, [regdMobileNo, userEmail]);

  useEffect(() => {
    if (regdMobileNo && userEmail) {
      fetchMediaData();
    }
  }, [regdMobileNo, userEmail, fetchMediaData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await checkUserRoleAndPermissions();
    await fetchMediaData();
    setRefreshing(false);
  }, [fetchMediaData]);

  const handleEdit = (item) => {
    setSelectedItem(item);
    setEditModalVisible(true);
  };

  // ✅ PUT update
  const handleSave = async (updatedData) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const apiUrl = `${baseUrl}/api/mediacorner`;

      const currentUserInfo = await getCurrentUserRole();
      const freshEmail = currentUserInfo.loggedin_email || '';

      const formData = new FormData();
      formData.append('leader_regd_mobile_no', regdMobileNo);
      formData.append('user_email_id', freshEmail);
      formData.append('media_header', updatedData.media_header);
      formData.append('media_narration', updatedData.media_narration);
      formData.append('media_url', updatedData.media_url);
      formData.append('media_type', MEDIA_TYPE);
      formData.append('id', updatedData.id);

      if (updatedData.media_file && updatedData.media_file.uri) {
        const fileUri = updatedData.media_file.uri;
        const fileName = updatedData.media_file.fileName || fileUri.split('/').pop();
        const fileType = updatedData.media_file.type || 'image/jpeg';
        formData.append('media_file', { uri: fileUri, name: fileName, type: fileType });
      } else {
        formData.append('media_file', null);
      }

      const result = await ApiService.authPut(apiUrl, formData, {}, true);

      if (result.success) {
        Alert.alert('✅ Success', 'Achievement updated successfully');
        setEditModalVisible(false);
        setSelectedItem(null);
        fetchMediaData();
      } else {
        throw new Error(result.message || 'Update failed');
      }
    } catch (err) {
      console.error('❌ Error updating achievement:', err);
      Alert.alert('Error', err.message || 'Failed to update achievement');
    }
  };

  // ✅ DELETE
  const handleDelete = async (item) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const currentUserInfo = await getCurrentUserRole();
      const freshEmail = currentUserInfo.loggedin_email || '';

      const apiUrl = `${baseUrl}/api/mediacorner/?leader_regd_mobile_no=${regdMobileNo}&user_email_id=${encodeURIComponent(
        freshEmail
      )}&id=${item._id || item.id}`;

      const result = await ApiService.authDelete(apiUrl);

      if (result.success) {
        Alert.alert('✅ Success', 'Achievement deleted successfully');
        await fetchMediaData();
      } else {
        throw new Error(result.message || 'Delete failed');
      }
    } catch (err) {
      console.error('❌ Error deleting achievement:', err);
      Alert.alert('Error', err.message || 'Failed to delete achievement');
    }
  };

  const handleAddSuccess = () => {
    setAddModalVisible(false);
    fetchMediaData();
  };

  return (
    <View style={styles.container}>
      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#f56c3aff" />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={fetchMediaData}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.postsContainer}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={['#f56c3aff']}
              tintColor="#f56c3aff"
            />
          }
        >
          {mediaData.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No achievements available</Text>
            </View>
          ) : (
            mediaData.map((item, index) => (
              <MediaItem
                key={item._id || item.id || index}
                item={item}
                regdMobileNo={regdMobileNo}
                userEmail={userEmail}
                isAdmin={isAdmin}
                onEdit={handleEdit}
                onDelete={handleDelete}
              />
            ))
          )}
        </ScrollView>
      )}

      <AddMediaFAB visible={isAdmin} onPress={() => setAddModalVisible(true)} />

      <EditMediaModal
        visible={editModalVisible}
        item={selectedItem}
        onClose={() => {
          setEditModalVisible(false);
          setSelectedItem(null);
        }}
        onSave={handleSave}
      />

      <AddMediaModal
        visible={addModalVisible}
        regdMobileNo={regdMobileNo}
        onClose={() => setAddModalVisible(false)}
        onSave={handleAddSuccess}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8f9fa' },

  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  loadingText: { marginTop: 10, fontSize: 16, color: '#666' },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  errorText: { fontSize: 16, color: '#e74c3c', marginBottom: 20, textAlign: 'center' },
  retryButton: { backgroundColor: '#f56c3aff', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  retryText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  emptyText: { fontSize: 16, color: '#999', textAlign: 'center' },

  postsContainer: { padding: 20, paddingBottom: 100, flexGrow: 1 },
  postItem: { backgroundColor: '#fff', padding: 15, marginBottom: 15, borderRadius: 8, elevation: 2 },
  postHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  postHeaderContent: { flex: 1 },
  postTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 5 },
  postDate: { fontSize: 12, color: '#888', marginBottom: 10 },
  postText: { fontSize: 14, color: '#333', lineHeight: 20 },
  postImage: { width: '100%', height: 300, borderRadius: 8, marginBottom: 10 },
  imageLoadingContainer: { justifyContent: 'center', alignItems: 'center', backgroundColor: '#f0f0f0' },
  imageErrorContainer: { justifyContent: 'center', alignItems: 'center', backgroundColor: '#ffebee' },
  imageErrorIcon: { fontSize: 48, marginBottom: 10, opacity: 0.5 },
  imageErrorText: { color: '#c62828', fontSize: 14 },
  linkButton: { marginTop: 10, backgroundColor: '#f56c3aff', padding: 10, borderRadius: 5, alignItems: 'center' },
  linkText: { color: '#fff', fontWeight: 'bold' },

  actionButton: {
    backgroundColor: 'rgba(52, 73, 94, 0.1)',
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 10,
  },
  actionButtonText: { fontSize: 20, color: '#2c3e50', fontWeight: 'bold', lineHeight: 20 },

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
  dropdownItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16 },
  dropdownItemIcon: { fontSize: 16, marginRight: 12 },
  dropdownItemText: { fontSize: 15, color: '#2c3e50', fontWeight: '500' },
  dropdownDeleteText: { color: '#e74c3c', fontWeight: '600' },
  dropdownSeparator: { height: 1, backgroundColor: '#ecf0f1', marginHorizontal: 8 },

  // Modals
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.5)', justifyContent: 'center', alignItems: 'center' },
  modalContainer: {
    width: '90%',
    maxHeight: '80%',
    backgroundColor: '#fff',
    borderRadius: 12,
    overflow: 'hidden',
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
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
  label: { fontSize: 14, fontWeight: '600', color: '#34495e', marginBottom: 8, marginTop: 10 },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: '#2c3e50',
    backgroundColor: '#f9f9f9',
    marginBottom: 8,
  },
  textArea: { height: 100, textAlignVertical: 'top', paddingTop: 12 },
  modalFooter: {
    flexDirection: 'row',
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#eee',
    gap: 10,
    backgroundColor: '#f8f9fa',
  },
  modalButton: { flex: 1, padding: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center', minHeight: 50 },
  cancelButton: { backgroundColor: '#ecf0f1', borderWidth: 1, borderColor: '#bdc3c7' },
  cancelButtonText: { color: '#7f8c8d', fontSize: 16, fontWeight: '600' },
  saveButton: {
    backgroundColor: '#f56c3aff',
    elevation: 2,
    shadowColor: '#f56c3aff',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  saveButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },

  imagePickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f4f8',
    padding: 15,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#f56c3aff',
    borderStyle: 'dashed',
    marginBottom: 15,
  },
  imagePickerIcon: { fontSize: 24, marginRight: 10 },
  imagePickerText: { color: '#f56c3aff', fontSize: 16, fontWeight: '600' },
  selectedImagePreview: {
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 15,
    backgroundColor: '#f8f9fa',
    padding: 15,
    borderRadius: 8,
  },
  previewImage: { width: 150, height: 150, borderRadius: 8, marginBottom: 10, borderWidth: 2, borderColor: '#f56c3aff' },
  imageInfoText: { fontSize: 12, color: '#7f8c8d', marginBottom: 10, textAlign: 'center' },
  removeImageButton: { backgroundColor: '#e74c3c', paddingHorizontal: 15, paddingVertical: 8, borderRadius: 6, marginTop: 5 },
  removeImageText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  currentImageInfo: {
    backgroundColor: '#e8f5e9',
    padding: 12,
    borderRadius: 8,
    marginTop: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#4caf50',
  },
  currentImageText: { fontSize: 12, color: '#2e7d32', fontStyle: 'italic' },

  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#f56c3aff',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  fabIcon: { fontSize: 32, color: '#fff', fontWeight: 'bold', lineHeight: 32 },

  videoContainer: {
    width: '100%',
    height: 250,
    backgroundColor: '#000',
    position: 'relative',
    borderRadius: 8,
    overflow: 'hidden',
    marginBottom: 10,
  },
  postVideoPlayer: { width: '100%', height: '100%' },
  videoOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  playButton: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(245, 108, 58, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
  },
  playIcon: { fontSize: 32, color: '#fff', marginLeft: 4 },
});

export default AboutConstituencyScreen;