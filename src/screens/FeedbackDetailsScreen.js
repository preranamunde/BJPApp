import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  Image,
  TouchableOpacity,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import EncryptedStorage from 'react-native-encrypted-storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ConfigService from '../services/ConfigService';
import ApiService from '../services/ApiService';

// ---------------------------------------------------------------------------
// Helpers for loading the attachment image
// ---------------------------------------------------------------------------

// "uploads\\feedback\\uf_attachment-123.png" / "http://x/y/uf_attachment-123.png?abc"
// -> "uf_attachment-123.png"
const extractFileName = (value) => {
  if (!value) return '';
  let v = String(value).trim().split('?')[0].split('#')[0];
  v = v.replace(/\\/g, '/');
  const parts = v.split('/');
  const last = parts[parts.length - 1] || '';
  try {
    return decodeURIComponent(last);
  } catch (e) {
    return last;
  }
};

const guessMimeFromName = (name) => {
  const ext = (name.split('.').pop() || '').toLowerCase();
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'jpg':
    case 'jpeg':
    default:
      return 'image/jpeg';
  }
};

// Fix localhost / LAN / double port / ngrok port / relative paths
const normalizeAttachmentUrl = async (rawUrl) => {
  const baseUrl = await ConfigService.getBaseUrl();
  let url = String(rawUrl).trim().replace(/\\/g, '/');

  if (/^https?:\/\//i.test(url)) {
    // :5000:5000 -> :5000
    url = url.replace(/(https?:\/\/[^/:]+):(\d+):(\d+)/, '$1:$3');

    // localhost / LAN / emulator host -> configured base URL
    if (/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.[\d.]+)(:\d+)?/i.test(url)) {
      url = url.replace(/^https?:\/\/[^/]+/i, baseUrl);
    }

    // ngrok URLs never use a port
    if (url.includes('ngrok-free.app') || url.includes('ngrok-free.dev')) {
      url = url.replace(/(ngrok-free\.(?:app|dev)):\d+/, '$1');
    }
  } else {
    // relative path such as "uploads/feedback/abc.png"
    url = `${baseUrl}/${url.replace(/^\/+/, '')}`;
  }

  return url;
};

const blobToDataUri = (blob, fallbackMime) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (!reader.result) {
        reject(new Error('Empty FileReader result'));
        return;
      }
      let result = String(reader.result);
      // Some RN versions return "data:application/octet-stream;base64,..." or "data:;base64,..."
      // which Image can fail to render, so force a proper image mime type.
      if (!/^data:image\//i.test(result)) {
        result = result.replace(/^data:[^;,]*/, `data:${fallbackMime}`);
      }
      resolve(result);
    };
    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(blob);
  });

const FeedbackDetailsScreen = ({ route, navigation }) => {
  const { feedbackId, ownerMobile, userEmail } = route.params;
  const [loading, setLoading] = useState(true);
  const [feedbackData, setFeedbackData] = useState(null);
  const [imageUri, setImageUri] = useState(null);
  const [imageLoading, setImageLoading] = useState(false);

  useEffect(() => {
    fetchFeedbackDetails();
  }, []);

  const fetchFeedbackDetails = async () => {
    try {
      console.log('📥 === FETCHING FEEDBACK DETAILS ===');
      console.log('Feedback ID:', feedbackId);
      console.log('Owner Mobile:', ownerMobile);
      console.log('User Email:', userEmail);

      const baseUrl = await ConfigService.getBaseUrl();
      const searchUrl = `${baseUrl}/api/userfeedback/search`;

      const queryParams =
        `leader_regd_mobile_no=${encodeURIComponent(ownerMobile)}` +
        `&user_email_id=${encodeURIComponent(userEmail)}` +
        `&uf_case_no=${encodeURIComponent(feedbackId)}`;

      console.log('🔗 Full URL:', `${searchUrl}?${queryParams}`);

      const result = await ApiService.authGet(`${searchUrl}?${queryParams}`);

      console.log('📥 Full API Response:', JSON.stringify(result, null, 2));

      if (!result) {
        throw new Error('No response from server');
      }

      if (!result.success) {
        console.error('❌ API returned error:', result.error);
        console.error('❌ API message:', result.message);
        throw new Error(result.message || result.error || 'Failed to fetch feedback');
      }

      // Check both result.data and result.data.data
      let feedbackItem = null;

      if (result.data) {
        if (result.data.data) {
          feedbackItem = result.data.data;
        } else {
          feedbackItem = result.data;
        }
      }

      // Some APIs return an array
      if (Array.isArray(feedbackItem)) {
        feedbackItem = feedbackItem[0];
      }

      if (!feedbackItem) {
        throw new Error('No feedback data in response');
      }

      console.log('📋 Feedback item keys:', Object.keys(feedbackItem));

      // Validate the feedback item has required fields
      if (!feedbackItem.uf_case_no && !feedbackItem._id) {
        console.error('❌ Invalid data structure');
        throw new Error(`Invalid feedback data. Fields: ${Object.keys(feedbackItem).join(', ')}`);
      }

      const attachment = feedbackItem.uf_attachment_url || feedbackItem.uf_attachment || null;

      const mappedData = {
        caseNo: feedbackItem.uf_case_no || feedbackId,
        type: feedbackItem.uf_type || 'feedback',
        subject: feedbackItem.uf_subject || 'No subject',
        description: feedbackItem.uf_desc || 'No description',
        status: getStatusLabel(feedbackItem.uf_status),
        createdAt: feedbackItem.createdAt
          ? new Date(feedbackItem.createdAt).toLocaleDateString('en-GB', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'N/A',
        updatedAt: feedbackItem.updatedAt
          ? new Date(feedbackItem.updatedAt).toLocaleDateString('en-GB', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'N/A',
        actionComments: feedbackItem.uf_action_taken_comments || 'No action taken yet',
        updatedBy: feedbackItem.updated_by || 'N/A',
        attachmentUrl: attachment,
      };

      console.log('✅ Mapped Data:', JSON.stringify(mappedData, null, 2));

      setFeedbackData(mappedData);

      // Load image if exists
      if (attachment) {
        console.log('📎 Loading attachment:', attachment);
        loadAttachmentImage(attachment);
      }

      console.log('✅ Feedback details loaded successfully');
    } catch (error) {
      console.error('❌ Error fetching feedback details:', error);
      console.error('❌ Error message:', error.message);

      Alert.alert(
        'Error',
        `Failed to load feedback details\n\nError: ${error.message}`,
        [
          {
            text: 'Go Back',
            onPress: () => navigation.goBack(),
          },
          {
            text: 'Retry',
            onPress: () => {
              setLoading(true);
              fetchFeedbackDetails();
            },
          },
        ]
      );
    } finally {
      setLoading(false);
    }
  };

  const loadAttachmentImage = async (attachmentUrl) => {
    setImageLoading(true);
    setImageUri(null);

    try {
      const baseUrl = await ConfigService.getBaseUrl();

      // ---- Auth (same storage keys as ApiService) ----
      const accessToken =
        (await AsyncStorage.getItem('jwt_token')) ||
        (await AsyncStorage.getItem('userAccessToken')) ||
        (await EncryptedStorage.getItem('ACCESS_TOKEN')) ||
        (await EncryptedStorage.getItem('accessToken'));
      const appKey = await EncryptedStorage.getItem('APP_KEY');

      console.log('🔐 Auth check for image:', {
        hasToken: !!accessToken,
        hasAppKey: !!appKey,
      });

      if (!appKey || !accessToken) {
        console.error('❌ Missing authentication credentials for image');
        setImageLoading(false);
        return;
      }

      // ---- Build candidate URLs ----
      const candidates = [];
      const fileName = extractFileName(attachmentUrl);

      // 1) Same endpoint Postman uses:
      //    GET /api/userfeedback/attachment/?leader_regd_mobile_no=..&user_email_id=..&uf_attachment=<file>
      const alreadyAttachmentEndpoint = String(attachmentUrl).includes('/api/userfeedback/attachment');
      if (!alreadyAttachmentEndpoint && fileName && ownerMobile && userEmail) {
        candidates.push(
          `${baseUrl}/api/userfeedback/attachment/` +
            `?leader_regd_mobile_no=${encodeURIComponent(ownerMobile)}` +
            `&user_email_id=${encodeURIComponent(userEmail)}` +
            `&uf_attachment=${encodeURIComponent(fileName)}`
        );
      }

      // 2) The URL exactly as the API returned it (normalized)
      const normalized = await normalizeAttachmentUrl(attachmentUrl);
      if (!candidates.includes(normalized)) {
        candidates.push(normalized);
      }

      // ---- Try each candidate until one returns an image ----
      let loadedUri = null;

      for (const mediaUrl of candidates) {
        try {
          console.log('📥 Loading attachment from:', mediaUrl);

          const response = await fetch(mediaUrl, {
            method: 'GET',
            headers: {
              'x-app-key': appKey,
              Authorization: `Bearer ${accessToken}`,
              'ngrok-skip-browser-warning': 'true',
              Accept: 'image/*',
            },
          });

          console.log('📥 Image response status:', response.status);

          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }

          const contentType = (response.headers.get('content-type') || '').toLowerCase();
          if (contentType.includes('json') || contentType.includes('html')) {
            throw new Error(`Not an image (content-type: ${contentType})`);
          }

          const blob = await response.blob();
          if (!blob || blob.size === 0) {
            throw new Error('Empty or invalid image data');
          }

          const fallbackMime = contentType.startsWith('image/')
            ? contentType.split(';')[0]
            : guessMimeFromName(fileName);

          loadedUri = await blobToDataUri(blob, fallbackMime);
          break;
        } catch (candidateError) {
          console.warn('⚠️ Candidate failed:', mediaUrl, candidateError.message);
        }
      }

      if (loadedUri) {
        setImageUri(loadedUri);
        console.log('✅ Attachment loaded successfully');
      }
    } catch (error) {
      console.error('❌ Error loading attachment:', error);
      console.error('❌ Error message:', error.message);
    } finally {
      setImageLoading(false);
    }
  };

  const getStatusLabel = (status) => {
    const statusStr = String(status || '').toLowerCase();
    switch (statusStr) {
      case 'pending':
        return 'Pending';
      case 'reported':
        return 'Reported';
      case 'completed':
      case 'resolved':
        return 'Resolved';
      case 'in progress':
      case 'inprogress':
        return 'In Progress';
      default:
        return 'Pending';
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'Resolved':
        return '#27ae60';
      case 'In Progress':
        return '#f39c12';
      case 'Reported':
        return '#3498db';
      default:
        return '#95a5a6';
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#e16e2b" />
        <Text style={styles.loadingText}>Loading details...</Text>
      </View>
    );
  }

  if (!feedbackData) {
    return (
      <View style={styles.errorContainer}>
        <Icon name="error-outline" size={60} color="#e74c3c" />
        <Text style={styles.errorText}>Failed to load feedback details</Text>
        <Text style={styles.errorSubtext}>
          Case No: {feedbackId}
        </Text>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => {
            setLoading(true);
            fetchFeedbackDetails();
          }}
          activeOpacity={0.7}
        >
          <Icon name="refresh" size={20} color="#fff" />
          <Text style={styles.retryButtonText}>Retry</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <Text style={styles.backButtonText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Custom Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            console.log('🔙 Back button pressed');
            navigation.goBack();
          }}
          style={styles.backIconButton}
          activeOpacity={0.7}
        >
          <Icon name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Feedback Details</Text>
        <View style={styles.headerRight} />
      </View>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
      >
        {/* Case Number & Type Card */}
        <View style={styles.topCard}>
          <View style={styles.caseNoSection}>
            <Text style={styles.caseNoLabel}>Case No</Text>
            <Text style={styles.caseNoValue}>{feedbackData.caseNo}</Text>
          </View>

          <View style={[
            styles.typeBadge,
            feedbackData.type === 'bug' && styles.bugBadge,
          ]}>
            <Icon
              name={feedbackData.type === 'feedback' ? 'feedback' : 'report-problem'}
              size={18}
              color="#fff"
            />
            <Text style={styles.typeText}>
              {feedbackData.type === 'feedback' ? 'Feedback' : 'Bug Report'}
            </Text>
          </View>
        </View>

        {/* Status Card */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Status</Text>
          <View style={[
            styles.statusBadge,
            { backgroundColor: getStatusColor(feedbackData.status) },
          ]}>
            <Icon name="info-outline" size={18} color="#fff" />
            <Text style={styles.statusText}>{feedbackData.status}</Text>
          </View>
        </View>

        {/* Subject Card */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Subject</Text>
          <Text style={styles.subjectText}>{feedbackData.subject}</Text>
        </View>

        {/* Description Card */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Description</Text>
          <Text style={styles.descriptionText}>{feedbackData.description}</Text>
        </View>

        {/* Action Comments Card */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Action Taken</Text>
          <View style={styles.actionCommentsBox}>
            <Icon name="comment" size={20} color="#27ae60" />
            <Text style={styles.actionCommentsText}>{feedbackData.actionComments}</Text>
          </View>
        </View>

        {/* Updated By Card */}
        {feedbackData.updatedBy && feedbackData.updatedBy !== 'N/A' && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Updated By</Text>
            <View style={styles.updatedByBox}>
              <Icon name="person" size={20} color="#e16e2b" />
              <Text style={styles.updatedByText}>{feedbackData.updatedBy}</Text>
            </View>
          </View>
        )}

        {/* Attachment Card */}
        {feedbackData.attachmentUrl && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Attachment</Text>
            {imageLoading ? (
              <View style={styles.imageLoadingContainer}>
                <ActivityIndicator size="large" color="#e16e2b" />
                <Text style={styles.imageLoadingText}>Loading image...</Text>
              </View>
            ) : imageUri ? (
              <TouchableOpacity activeOpacity={0.9}>
                <Image
                  source={{ uri: imageUri }}
                  style={styles.attachmentImage}
                  resizeMode="contain"
                  onError={(e) => {
                    console.error('❌ Image rendering error:', e.nativeEvent?.error);
                    setImageUri(null);
                  }}
                />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.imageErrorContainer}
                activeOpacity={0.7}
                onPress={() => loadAttachmentImage(feedbackData.attachmentUrl)}
              >
                <Icon name="broken-image" size={50} color="#bdc3c7" />
                <Text style={styles.imageErrorText}>Failed to load image</Text>
                <Text style={styles.imageRetryText}>Tap to retry</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Timestamps Card */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Timeline</Text>

          <View style={styles.timestampRow}>
            <View style={styles.timestampIcon}>
              <Icon name="access-time" size={18} color="#e16e2b" />
            </View>
            <View style={styles.timestampContent}>
              <Text style={styles.timestampLabel}>Created</Text>
              <Text style={styles.timestampValue}>{feedbackData.createdAt}</Text>
            </View>
          </View>

          <View style={[styles.timestampRow, { marginBottom: 0 }]}>
            <View style={styles.timestampIcon}>
              <Icon name="update" size={18} color="#e16e2b" />
            </View>
            <View style={styles.timestampContent}>
              <Text style={styles.timestampLabel}>Last Updated</Text>
              <Text style={styles.timestampValue}>{feedbackData.updatedAt}</Text>
            </View>
          </View>
        </View>

        {/* Bottom spacing */}
        <View style={{ height: 20 }} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 30,
    paddingVertical: 16,
    backgroundColor: '#e16e2b',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  backIconButton: {
    padding: 8,
    marginLeft: -8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
    flex: 1,
    textAlign: 'center',
    marginRight: 40,
  },
  headerRight: {
    width: 24,
  },
  scrollView: {
    flex: 1,
    padding: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#7f8c8d',
    fontWeight: '500',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    padding: 20,
  },
  errorText: {
    marginTop: 20,
    fontSize: 18,
    color: '#e74c3c',
    textAlign: 'center',
    fontWeight: '600',
  },
  errorSubtext: {
    marginTop: 8,
    fontSize: 14,
    color: '#7f8c8d',
    textAlign: 'center',
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 24,
    paddingHorizontal: 32,
    paddingVertical: 14,
    backgroundColor: '#3498db',
    borderRadius: 8,
    elevation: 3,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  backButton: {
    marginTop: 12,
    paddingHorizontal: 32,
    paddingVertical: 14,
    backgroundColor: '#e16e2b',
    borderRadius: 8,
    elevation: 3,
  },
  backButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  topCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 12,
    marginBottom: 16,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  caseNoSection: {
    flex: 1,
  },
  caseNoLabel: {
    fontSize: 13,
    color: '#7f8c8d',
    marginBottom: 6,
    fontWeight: '600',
  },
  caseNoValue: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#e16e2b',
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#3498db',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
  },
  bugBadge: {
    backgroundColor: '#e74c3c',
  },
  typeText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: 'bold',
  },
  card: {
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 12,
    marginBottom: 16,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  cardLabel: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#7f8c8d',
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'flex-start',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
  },
  statusText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: 'bold',
  },
  subjectText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#2c3e50',
    lineHeight: 28,
  },
  descriptionText: {
    fontSize: 16,
    color: '#34495e',
    lineHeight: 26,
  },
  actionCommentsBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#e8f8f5',
    padding: 16,
    borderRadius: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#27ae60',
  },
  actionCommentsText: {
    flex: 1,
    fontSize: 15,
    color: '#27ae60',
    lineHeight: 22,
    fontWeight: '500',
  },
  updatedByBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff5f0',
    padding: 16,
    borderRadius: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#e16e2b',
  },
  updatedByText: {
    fontSize: 15,
    color: '#e16e2b',
    fontWeight: '600',
  },
  imageLoadingContainer: {
    height: 220,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f9f9f9',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderStyle: 'dashed',
  },
  imageLoadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#7f8c8d',
  },
  attachmentImage: {
    width: '100%',
    height: 280,
    borderRadius: 10,
    backgroundColor: '#f0f0f0',
  },
  imageErrorContainer: {
    height: 220,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f9f9f9',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderStyle: 'dashed',
  },
  imageErrorText: {
    marginTop: 12,
    fontSize: 14,
    color: '#7f8c8d',
  },
  imageRetryText: {
    marginTop: 4,
    fontSize: 12,
    color: '#e16e2b',
    fontWeight: '600',
  },
  timestampRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  timestampIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff5f0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  timestampContent: {
    flex: 1,
    justifyContent: 'center',
  },
  timestampLabel: {
    fontSize: 13,
    color: '#7f8c8d',
    fontWeight: '600',
    marginBottom: 4,
  },
  timestampValue: {
    fontSize: 15,
    color: '#2c3e50',
    fontWeight: '500',
  },
});

export default FeedbackDetailsScreen;