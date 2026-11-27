import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ScrollView,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  Alert,
  Modal,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import EncryptedStorage from 'react-native-encrypted-storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ConfigService from '../services/ConfigService';
import ApiService from '../services/ApiService';
import { getCurrentUserRole, checkIfCurrentUserIsAdmin } from '../../App';
import { useTranslation } from '../context/TranslationContext';
import TranslatableText from '../components/TranslatableText';
import LocalStorageService from '../services/LocalStorageService';
import UpdateStatusService from '../services/UpdateStatusService';

// ✅ Dr. Laxmi Prasad Sharma - static contact details
const LEADER_CONTACT = {
  mobile: '9434179151',
  mobileDisplay: '+91 9434179151',
  mobileDial: '+919434179151',
  landlineDisplay: '011-24305692',
  landlineDial: '+911124305692',
  email: 'lp.sharma@nic.in',
};

const DEFAULT_OWNER_MOBILE = '9434179151';

const ThreeDotMenu = ({ visible, position, onEdit, onDelete, onDismiss }) => {
  if (!visible) return null;

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      onRequestClose={onDismiss}
    >
      <TouchableOpacity
        style={styles.dropdownOverlay}
        activeOpacity={1}
        onPress={onDismiss}
      >
        <View
          style={[
            styles.dropdownMenu,
            {
              top: position.y,
              left: position.x - 120,
            },
          ]}
        >
          <TouchableOpacity
            style={styles.dropdownItem}
            onPress={onEdit}
            activeOpacity={0.7}
          >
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
            <Text style={[styles.dropdownItemText, styles.dropdownDeleteText]}>
              Delete
            </Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </Modal>
  );
};

const ContactUsScreen = () => {
  useTranslation();

  const [socialMediaData, setSocialMediaData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [memberId, setMemberId] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userRole, setUserRole] = useState('user');
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  // Social media dropdown / modals
  const [dropdownVisible, setDropdownVisible] = useState(false);
  const [dropdownPosition, setDropdownPosition] = useState({ x: 0, y: 0 });
  const [editSocialMediaModalVisible, setEditSocialMediaModalVisible] = useState(false);
  const [editingSocialMediaData, setEditingSocialMediaData] = useState({
    facebook: '',
    twitter: '',
    linkedin: '',
    instagram: '',
  });
  const [isDeleting, setIsDeleting] = useState(false);

  const [addSocialMediaModalVisible, setAddSocialMediaModalVisible] = useState(false);
  const [addSocialMediaData, setAddSocialMediaData] = useState({
    facebook: '',
    twitter: '',
    linkedin: '',
    instagram: '',
  });
  const [addSocialMediaLoading, setAddSocialMediaLoading] = useState(false);

  useEffect(() => {
    loadSocialMediaData();
  }, []);

  // ───────────────────────── Member info ─────────────────────────
  const getMemberInfoFromStorage = async () => {
    try {
      console.log('📱 [ContactUs] Fetching owner mobile number...');

      const ownerMobile = await EncryptedStorage.getItem('OWNER_MOBILE');
      if (ownerMobile && ownerMobile.trim() !== '') {
        console.log('✅ [ContactUs] Found owner mobile from OWNER_MOBILE:', ownerMobile);
        return { memberId: ownerMobile };
      }

      const appOwnerInfoStr = await EncryptedStorage.getItem('AppOwnerInfo');
      if (appOwnerInfoStr) {
        const appOwnerInfo = JSON.parse(appOwnerInfoStr);

        const possibleMobileFields = [
          'mobile_no',
          'regdMobileNo',
          'mobile_number',
          'client_mobile',
          'owner_mobile',
          'Mobile',
          'MobileNo',
          'phone',
          'phoneNumber',
          'mobileNo',
          'member_id',
          'user_id',
        ];

        for (const field of possibleMobileFields) {
          if (appOwnerInfo[field]) {
            const mobileValue = String(appOwnerInfo[field]).trim();
            console.log(`✅ [ContactUs] Found owner mobile in field '${field}':`, mobileValue);
            await EncryptedStorage.setItem('OWNER_MOBILE', mobileValue);
            return { memberId: mobileValue };
          }
        }
        console.warn('⚠️ [ContactUs] No mobile field found in AppOwnerInfo');
      }

      if (global.owner_mobile && global.owner_mobile.trim() !== '') {
        return { memberId: global.owner_mobile };
      }

      console.warn(`⚠️ [ContactUs] No owner mobile found, using default: ${DEFAULT_OWNER_MOBILE}`);
      return { memberId: DEFAULT_OWNER_MOBILE };
    } catch (error) {
      console.error('❌ [ContactUs] Error retrieving member info:', error);
      return { memberId: DEFAULT_OWNER_MOBILE };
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
      console.error('❌ Error checking admin role:', error);
      setIsAdmin(false);
      return false;
    }
  };

  // ───────────────────────── Social media API ─────────────────────────
  const fetchSocialMedia = async (memberIdentifier) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const currentUserInfo = await getCurrentUserRole();
      const userEmailId = currentUserInfo.loggedin_email || '';

      const endpoint = `${baseUrl}/api/socialmedia/?leader_regd_mobile_no=${encodeURIComponent(
        memberIdentifier
      )}&user_email_id=${encodeURIComponent(userEmailId)}`;

      console.log('📱 Fetching social media for Contact Us:', endpoint);

      const result = await ApiService.authGet(endpoint);

      return {
        success: result.success,
        data: result.success ? result.data : null,
        error: result.success ? null : result.error || result.message,
      };
    } catch (error) {
      console.error('❌ API Error (socialmedia in ContactUs):', error);
      return { success: false, error: error.message };
    }
  };

  const updateSocialMedia = async (memberIdentifier, data) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const currentUserInfo = await getCurrentUserRole();
      const userEmailId = currentUserInfo.loggedin_email || '';

      const endpoint = `${baseUrl}/api/socialmedia/`;
      const requestBody = {
        leader_regd_mobile_no: memberIdentifier,
        user_email_id: userEmailId,
        social_media: { ...data },
      };

      const result = await ApiService.authPut(endpoint, requestBody);
      return {
        success: result.success,
        data: result.success ? result.data : null,
        error: result.success ? null : result.error || result.message,
      };
    } catch (error) {
      console.error('API Error (update social media):', error);
      return { success: false, error: error.message };
    }
  };

  const deleteSocialMedia = async (memberIdentifier) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const currentUserInfo = await getCurrentUserRole();
      const userEmailId = currentUserInfo.loggedin_email || '';

      const queryParams = new URLSearchParams({
        leader_regd_mobile_no: memberIdentifier,
        user_email_id: userEmailId,
      }).toString();

      const endpoint = `${baseUrl}/api/socialmedia/?${queryParams}`;
      const result = await ApiService.authDelete(endpoint);

      if (result.success) {
        return { success: true, data: result.data, error: null };
      }
      let errorMessage = 'Delete failed';
      if (result.error) {
        errorMessage =
          typeof result.error === 'string'
            ? result.error
            : result.error.message || JSON.stringify(result.error);
      }
      return { success: false, data: null, error: errorMessage };
    } catch (error) {
      console.error('API Error (delete social media):', error);
      return { success: false, error: error.message || 'Network error occurred' };
    }
  };

  const createSocialMedia = async (memberIdentifier, data) => {
    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const currentUserInfo = await getCurrentUserRole();
      const userEmailId = currentUserInfo.loggedin_email || '';

      const endpoint = `${baseUrl}/api/socialmedia/`;
      const requestBody = {
        leader_regd_mobile_no: memberIdentifier,
        user_email_id: userEmailId,
        social_media: { ...data },
      };

      const result = await ApiService.authPost(endpoint, requestBody);
      return {
        success: result.success,
        data: result.success ? result.data : null,
        error: result.success ? null : result.error || result.message,
      };
    } catch (error) {
      console.error('API Error (create social media):', error);
      return { success: false, error: error.message };
    }
  };

  // ───────────────────────── Loading with cache ─────────────────────────
  const loadDataWithCache = async (cacheKey, fetchFunction, ...params) => {
    try {
      const updateFlag = params[params.length - 1];
      const fetchParams = params.slice(0, -1);

      const cached = await LocalStorageService.getData(cacheKey);
      const hasCachedData = !!cached;

      let booleanFlag = null;
      if (updateFlag === true || updateFlag === 'true' || updateFlag === 1 || updateFlag === '1') {
        booleanFlag = true;
      } else if (updateFlag === false || updateFlag === 'false' || updateFlag === 0 || updateFlag === '0') {
        booleanFlag = false;
      }

      let shouldFetchFresh;
      if (!hasCachedData) {
        shouldFetchFresh = true;
      } else if (booleanFlag === true) {
        shouldFetchFresh = true;
      } else {
        shouldFetchFresh = false;
      }

      if (shouldFetchFresh) {
        const result = await fetchFunction(...fetchParams);

        if (result.success && result.data) {
          await LocalStorageService.storeData(cacheKey, result.data);

          const flagName = Object.keys(UpdateStatusService.UPDATE_FLAG_TO_CACHE_KEY).find(
            (key) => UpdateStatusService.UPDATE_FLAG_TO_CACHE_KEY[key] === cacheKey
          );
          if (flagName) {
            await UpdateStatusService.markAsUpdated(flagName);
          }
          return result;
        }

        if (hasCachedData) {
          console.log('   ⚠️ API failed, using cache as fallback');
          return { success: true, data: cached };
        }
        return result;
      }

      return { success: true, data: cached };
    } catch (error) {
      console.error(`   ❌ Error: ${error.message}`);
      const cached = await LocalStorageService.getData(cacheKey);
      if (cached) {
        return { success: true, data: cached };
      }
      return { success: false, error: error.message };
    }
  };

  const loadSocialMediaData = async () => {
    try {
      setLoading(true);

      await checkAdminRole();

      const memberInfo = await getMemberInfoFromStorage();
      setMemberId(memberInfo.memberId);

      const isFirstLaunch = await LocalStorageService.isFirstLaunch();

      let updateFlags = null;

      if (!isFirstLaunch) {
        const currentUserInfo = await getCurrentUserRole();
        const userEmailId = currentUserInfo.loggedin_email || '';

        updateFlags = await UpdateStatusService.checkUpdateStatus(
          memberInfo.memberId,
          userEmailId
        );

        if (updateFlags) {
          await UpdateStatusService.clearUpdatedCaches(updateFlags);
        } else {
          updateFlags = { updatedSM: true };
        }
      }

      const socialMedia = await loadDataWithCache(
        'SOCIAL_MEDIA',
        fetchSocialMedia,
        memberInfo.memberId,
        updateFlags?.updatedSM || isFirstLaunch
      );

      if (socialMedia.success && socialMedia.data?.social_media) {
        setSocialMediaData(socialMedia.data.social_media);
      } else {
        setSocialMediaData(null);
        console.error('❌ [ContactUs] Failed to load social media:', socialMedia.error);
      }

      if (isFirstLaunch) {
        await LocalStorageService.setHasLaunched();
        const initialFlags = { updatedSM: false, updatedContactus: false };
        await AsyncStorage.setItem('UPDATE_FLAGS', JSON.stringify(initialFlags));
      }
    } catch (error) {
      console.error('❌ [ContactUs] Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };

  // ───────────────────────── Handlers ─────────────────────────
  const handleCall = (phoneNumber) => {
    Linking.openURL(`tel:${phoneNumber}`);
  };

  const handleEmail = (email) => {
    Linking.openURL(`mailto:${email}`);
  };

  const handleSocialMedia = (url) => {
    if (url && url.trim() !== '') {
      Linking.openURL(url);
    }
  };

  const handleMenuPress = (event) => {
    const { pageX, pageY } = event.nativeEvent;
    setDropdownPosition({ x: pageX, y: pageY + 10 });
    setDropdownVisible(true);
  };

  const handleEdit = () => {
    setDropdownVisible(false);
    setEditingSocialMediaData({
      facebook: socialMediaData?.facebook || '',
      twitter: socialMediaData?.twitter || '',
      linkedin: socialMediaData?.linkedin || '',
      instagram: socialMediaData?.instagram || '',
    });
    setEditSocialMediaModalVisible(true);
  };

  const handleDelete = () => {
    setDropdownVisible(false);
    Alert.alert(
      'Delete Social Media',
      'Are you sure you want to delete all social media links? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setIsDeleting(true);
            try {
              const result = await deleteSocialMedia(memberId);
              if (result.success) {
                await UpdateStatusService.markApiStale(memberId, 'updatedSM');
                setSocialMediaData(null);
                Alert.alert('Success', 'Social media deleted successfully');
                await loadSocialMediaData();
              } else {
                Alert.alert('Error', result.error || 'Failed to delete social media');
              }
            } catch (error) {
              Alert.alert('Error', 'Failed to delete social media');
            } finally {
              setIsDeleting(false);
            }
          },
        },
      ]
    );
  };

  const handleAddSocialMedia = () => {
    setAddSocialMediaData({ facebook: '', twitter: '', linkedin: '', instagram: '' });
    setAddSocialMediaModalVisible(true);
  };

  const handleSaveAddSocialMedia = async () => {
    try {
      if (
        !addSocialMediaData.facebook.trim() &&
        !addSocialMediaData.twitter.trim() &&
        !addSocialMediaData.linkedin.trim() &&
        !addSocialMediaData.instagram.trim()
      ) {
        Alert.alert('Validation Error', 'Please fill at least one social media link');
        return;
      }

      setAddSocialMediaLoading(true);

      const result = await createSocialMedia(memberId, addSocialMediaData);

      if (result.success) {
        await UpdateStatusService.markApiStale(memberId, 'updatedSM');
        Alert.alert('Success', 'Social media added successfully');
        setAddSocialMediaModalVisible(false);
        await loadSocialMediaData();
      } else {
        Alert.alert('Error', result.error || 'Failed to add social media');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to add social media');
    } finally {
      setAddSocialMediaLoading(false);
    }
  };

  const handleSaveSocialMedia = async () => {
    try {
      const result = await updateSocialMedia(memberId, editingSocialMediaData);
      if (result.success) {
        await UpdateStatusService.markApiStale(memberId, 'updatedSM');
        Alert.alert('Success', 'Social media updated successfully');
        setEditSocialMediaModalVisible(false);
        await loadSocialMediaData();
      } else {
        Alert.alert('Error', result.error || 'Failed to update social media');
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to update social media');
    }
  };

  const getSocialMediaItems = () => {
    if (!socialMediaData) return [];

    const strip = (url) => url.replace(/^https?:\/\/(www\.)?/, '');
    const items = [];

    if (socialMediaData.facebook) {
      items.push({
        icon: 'facebook',
        label: 'Facebook',
        handle: strip(socialMediaData.facebook),
        url: socialMediaData.facebook,
      });
    }
    if (socialMediaData.twitter) {
      items.push({
        icon: 'alternate-email',
        label: 'X (Twitter)',
        handle: strip(socialMediaData.twitter),
        url: socialMediaData.twitter,
      });
    }
    if (socialMediaData.linkedin) {
      items.push({
        icon: 'work',
        label: 'LinkedIn',
        handle: strip(socialMediaData.linkedin),
        url: socialMediaData.linkedin,
      });
    }
    if (socialMediaData.instagram) {
      items.push({
        icon: 'photo-camera',
        label: 'Instagram',
        handle: strip(socialMediaData.instagram),
        url: socialMediaData.instagram,
      });
    }

    return items;
  };

  // ───────────────────────── Render ─────────────────────────
  if (loading) {
    return (
      <View style={[styles.container, styles.loadingContainer]}>
        <ActivityIndicator size="large" color="#e16e2b" />
        <Text style={styles.loadingText}>Loading contact information...</Text>
      </View>
    );
  }

  const socialMediaItems = getSocialMediaItems();

  const renderSocialInput = (label, icon, key, placeholder, setter, data) => (
    <View style={styles.editInputContainer}>
      <View style={styles.socialMediaLabelContainer}>
        <Text style={styles.socialMediaIcon}>{icon}</Text>
        <TranslatableText style={styles.editInputLabel}>{label}</TranslatableText>
      </View>
      <TextInput
        style={styles.editInput}
        value={data[key]}
        onChangeText={(text) => setter({ ...data, [key]: text })}
        placeholder={placeholder}
        keyboardType="url"
        autoCapitalize="none"
      />
    </View>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 30 }}>
      {/* Header Section */}
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <Icon name="support-agent" size={40} color="white" />
        </View>
        <TranslatableText style={styles.pageTitle}>Contact Us</TranslatableText>
        <TranslatableText style={styles.subtitle}>We're here to help you</TranslatableText>
      </View>

      {/* Contact Methods */}
      <View style={styles.contactSection}>
        <TranslatableText style={styles.sectionTitle}>Get In Touch</TranslatableText>

        {/* Phone Numbers */}
        <View style={styles.contactCard}>
          <View style={styles.contactHeader}>
            <View style={styles.contactIconContainer}>
              <Icon name="call" size={20} color="white" />
            </View>
            <TranslatableText style={styles.contactTitle}>Phone Numbers</TranslatableText>
          </View>

          <TouchableOpacity
            style={styles.contactItem}
            onPress={() => handleCall(LEADER_CONTACT.mobileDial)}
          >
            <View style={styles.contactItemIcon}>
              <Icon name="smartphone" size={18} color="#e16e2b" />
            </View>
            <View style={styles.phoneTextContainer}>
              <Text style={styles.contactItemText}>{LEADER_CONTACT.mobileDisplay}</Text>
              <TranslatableText style={styles.phoneLabel}>Mobile</TranslatableText>
            </View>
            <Icon name="arrow-forward-ios" size={16} color="#e16e2b" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.contactItem}
            onPress={() => handleCall(LEADER_CONTACT.landlineDial)}
          >
            <View style={styles.contactItemIcon}>
              <Icon name="phone" size={18} color="#e16e2b" />
            </View>
            <View style={styles.phoneTextContainer}>
              <Text style={styles.contactItemText}>{LEADER_CONTACT.landlineDisplay}</Text>
              <TranslatableText style={styles.phoneLabel}>Landline</TranslatableText>
            </View>
            <Icon name="arrow-forward-ios" size={16} color="#e16e2b" />
          </TouchableOpacity>
        </View>

        {/* Email */}
        <View style={styles.contactCard}>
          <View style={styles.contactHeader}>
            <View style={styles.contactIconContainer}>
              <Icon name="email" size={20} color="white" />
            </View>
            <TranslatableText style={styles.contactTitle}>Email ID</TranslatableText>
          </View>

          <TouchableOpacity
            style={styles.contactItem}
            onPress={() => handleEmail(LEADER_CONTACT.email)}
          >
            <View style={styles.contactItemIcon}>
              <Icon name="mail-outline" size={18} color="#e16e2b" />
            </View>
            <Text style={styles.contactItemText}>{LEADER_CONTACT.email}</Text>
            <Icon name="arrow-forward-ios" size={16} color="#e16e2b" />
          </TouchableOpacity>
        </View>

        {/* Social Media */}
        <View style={styles.contactCard}>
          <View style={styles.cardWithMenu}>
            {isAdmin && socialMediaItems.length > 0 && (
              <TouchableOpacity style={styles.cardMenuButton} onPress={handleMenuPress}>
                <Text style={styles.cardMenuButtonText}>⋮</Text>
              </TouchableOpacity>
            )}

            <View style={styles.contactHeader}>
              <View style={styles.contactIconContainer}>
                <Icon name="share" size={20} color="white" />
              </View>
              <TranslatableText style={styles.contactTitle}>Social Media</TranslatableText>
            </View>
          </View>

          {socialMediaItems.length > 0 ? (
            socialMediaItems.map((item, index) => (
              <TouchableOpacity
                key={index}
                style={styles.contactItem}
                onPress={() => handleSocialMedia(item.url)}
              >
                <View style={styles.contactItemIcon}>
                  <Icon name={item.icon} size={18} color="#e16e2b" />
                </View>
                <View style={styles.socialTextContainer}>
                  <Text style={styles.socialLabel}>{item.label}</Text>
                  <Text style={styles.socialHandle}>{item.handle}</Text>
                </View>
                <Icon name="arrow-forward-ios" size={16} color="#e16e2b" />
              </TouchableOpacity>
            ))
          ) : (
            <View style={styles.emptyStateContainer}>
              <Icon name="link-off" size={48} color="#bdc3c7" />
              <TranslatableText style={styles.emptyStateTitle}>
                No Social Media Links
              </TranslatableText>
              <TranslatableText style={styles.emptyStateText}>
                No social media information has been added yet.
              </TranslatableText>
              {isAdmin && (
                <TouchableOpacity style={styles.addOfficeButton} onPress={handleAddSocialMedia}>
                  <Icon name="add" size={20} color="white" />
                  <TranslatableText style={styles.addOfficeButtonText}>
                    Add Social Media
                  </TranslatableText>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        <ThreeDotMenu
          visible={dropdownVisible}
          position={dropdownPosition}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onDismiss={() => setDropdownVisible(false)}
        />
      </View>

      {/* Footer */}
      <View style={styles.footer}>
        <TranslatableText style={styles.footerText}>Available 24/7 for your support</TranslatableText>
        <View style={styles.footerDivider} />
        <TranslatableText style={styles.footerSubtext}>Response time: Within 2-4 hours</TranslatableText>
      </View>

      {/* Edit Social Media Modal */}
      <Modal
        visible={editSocialMediaModalVisible}
        animationType="slide"
        presentationStyle="formSheet"
        onRequestClose={() => setEditSocialMediaModalVisible(false)}
      >
        <SafeAreaView style={styles.editModalContainer}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.editModalContent}
          >
            <View style={styles.editModalHeader}>
              <TouchableOpacity
                onPress={() => setEditSocialMediaModalVisible(false)}
                style={styles.editModalCloseButton}
              >
                <Text style={styles.editModalCloseText}>✕</Text>
              </TouchableOpacity>
              <View style={styles.editModalTitleContainer}>
                <Text style={styles.editModalTitle}>Edit Social Media</Text>
              </View>
              <TouchableOpacity onPress={handleSaveSocialMedia} style={styles.editModalSaveButton}>
                <Text style={styles.editModalSaveText}>Save</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.editModalBody}>
              <View style={styles.editFormContainer}>
                <Text style={styles.editSectionTitle}>Social Media Links</Text>

                {renderSocialInput('FACEBOOK', '📘', 'facebook', 'Facebook URL', setEditingSocialMediaData, editingSocialMediaData)}
                {renderSocialInput('TWITTER / X', '🐦', 'twitter', 'Twitter/X URL', setEditingSocialMediaData, editingSocialMediaData)}
                {renderSocialInput('LINKEDIN', '💼', 'linkedin', 'LinkedIn URL', setEditingSocialMediaData, editingSocialMediaData)}
                {renderSocialInput('INSTAGRAM', '📸', 'instagram', 'Instagram URL', setEditingSocialMediaData, editingSocialMediaData)}
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* Add Social Media Modal */}
      <Modal
        visible={addSocialMediaModalVisible}
        animationType="slide"
        presentationStyle="formSheet"
        onRequestClose={() => setAddSocialMediaModalVisible(false)}
      >
        <SafeAreaView style={styles.editModalContainer}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.editModalContent}
          >
            <View style={styles.editModalHeader}>
              <TouchableOpacity
                onPress={() => setAddSocialMediaModalVisible(false)}
                style={styles.editModalCloseButton}
              >
                <Text style={styles.editModalCloseText}>✕</Text>
              </TouchableOpacity>
              <View style={styles.editModalTitleContainer}>
                <TranslatableText style={styles.editModalTitle}>Add Social Media</TranslatableText>
              </View>
              <TouchableOpacity
                onPress={handleSaveAddSocialMedia}
                style={styles.editModalSaveButton}
                disabled={addSocialMediaLoading}
              >
                {addSocialMediaLoading ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <TranslatableText style={styles.editModalSaveText}>Save</TranslatableText>
                )}
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.editModalBody}>
              <View style={styles.editFormContainer}>
                <TranslatableText style={styles.editSectionTitle}>Social Media Links</TranslatableText>

                {renderSocialInput('FACEBOOK', '📘', 'facebook', 'e.g., fb.com/leaderprofile', setAddSocialMediaData, addSocialMediaData)}
                {renderSocialInput('TWITTER / X', '🐦', 'twitter', 'e.g., @leaderhandle', setAddSocialMediaData, addSocialMediaData)}
                {renderSocialInput('LINKEDIN', '💼', 'linkedin', 'e.g., linkedin.com/in/leaderprofile', setAddSocialMediaData, addSocialMediaData)}
                {renderSocialInput('INSTAGRAM', '📸', 'instagram', 'e.g., @leadergram', setAddSocialMediaData, addSocialMediaData)}

                <View style={styles.infoContainer}>
                  <Text style={styles.infoText}>
                    Fill in at least one social media link. You can add full URLs or just usernames/handles.
                  </Text>
                </View>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  header: {
    backgroundColor: '#e16e2b',
    paddingVertical: 40,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    marginBottom: 20,
  },
  headerIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 15,
  },
  pageTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.9)',
    textAlign: 'center',
  },
  contactSection: {
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 16,
    textAlign: 'center',
  },
  contactCard: {
    backgroundColor: 'white',
    borderRadius: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 5,
    overflow: 'hidden',
  },
  contactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e16e2b',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  contactIconContainer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  contactTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: 'white',
  },
  contactItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  contactItemIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(225, 110, 43, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  contactItemText: {
    fontSize: 15,
    color: '#2c3e50',
    flex: 1,
    fontWeight: '500',
  },
  phoneTextContainer: {
    flex: 1,
  },
  phoneLabel: {
    fontSize: 12,
    color: '#7f8c8d',
    marginTop: 2,
  },
  emptyContactText: {
    fontSize: 14,
    color: '#7f8c8d',
  },
  socialTextContainer: {
    flex: 1,
    marginLeft: 12,
  },
  socialLabel: {
    fontSize: 15,
    color: '#2c3e50',
    fontWeight: '600',
  },
  socialHandle: {
    fontSize: 13,
    color: '#7f8c8d',
    marginTop: 2,
  },
  footer: {
    backgroundColor: 'white',
    marginHorizontal: 16,
    marginTop: 10,
    padding: 20,
    borderRadius: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 3,
  },
  footerText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#e16e2b',
    textAlign: 'center',
  },
  footerDivider: {
    width: 60,
    height: 2,
    backgroundColor: '#e16e2b',
    marginVertical: 8,
    borderRadius: 1,
  },
  footerSubtext: {
    fontSize: 13,
    color: '#7f8c8d',
    textAlign: 'center',
  },
  loadingContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: '#7f8c8d',
  },
  dropdownOverlay: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  dropdownMenu: {
    position: 'absolute',
    backgroundColor: 'white',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 8,
    minWidth: 140,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  dropdownItemIcon: {
    fontSize: 16,
    marginRight: 12,
  },
  dropdownItemText: {
    fontSize: 15,
    color: '#2c3e50',
    fontWeight: '500',
  },
  dropdownSeparator: {
    height: 1,
    backgroundColor: '#ecf0f1',
    marginHorizontal: 8,
  },
  dropdownDeleteItem: {
    backgroundColor: 'rgba(231, 76, 60, 0.05)',
  },
  dropdownDeleteText: {
    color: '#e74c3c',
  },
  editModalContainer: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  editModalContent: {
    flex: 1,
  },
  editModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: 'white',
    borderBottomWidth: 1,
    borderBottomColor: '#ecf0f1',
  },
  editModalCloseButton: {
    padding: 8,
  },
  editModalCloseText: {
    fontSize: 24,
    color: '#7f8c8d',
  },
  editModalTitleContainer: {
    flex: 1,
    alignItems: 'center',
  },
  editModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#2c3e50',
  },
  editModalSaveButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#e16e2b',
    borderRadius: 8,
  },
  editModalSaveText: {
    color: 'white',
    fontWeight: '600',
    fontSize: 15,
  },
  editModalBody: {
    flex: 1,
    padding: 16,
  },
  editFormContainer: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
  },
  editSectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginBottom: 16,
  },
  editInputContainer: {
    marginBottom: 16,
  },
  editInputLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#7f8c8d',
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  editInput: {
    backgroundColor: '#f8f9fa',
    borderWidth: 1,
    borderColor: '#ecf0f1',
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    color: '#2c3e50',
  },
  emptyStateContainer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyStateTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#2c3e50',
    marginTop: 16,
    marginBottom: 8,
  },
  emptyStateText: {
    fontSize: 14,
    color: '#7f8c8d',
    textAlign: 'center',
    marginBottom: 20,
  },
  addOfficeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e16e2b',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  addOfficeButtonText: {
    color: 'white',
    fontSize: 15,
    fontWeight: '600',
  },
  cardWithMenu: {
    position: 'relative',
  },
  cardMenuButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  cardMenuButtonText: {
    fontSize: 20,
    color: '#e16e2b',
    fontWeight: 'bold',
    lineHeight: 20,
  },
  socialMediaLabelContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  socialMediaIcon: {
    fontSize: 16,
  },
  infoContainer: {
    backgroundColor: 'rgba(52, 152, 219, 0.1)',
    padding: 12,
    borderRadius: 8,
    marginTop: 8,
  },
  infoText: {
    fontSize: 13,
    color: '#3498db',
    lineHeight: 18,
  },
});

export default ContactUsScreen;