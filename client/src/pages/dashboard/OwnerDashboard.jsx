import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Edit2,
  Trash2,
  Home,
  Users,
  Eye,
  Building2,
  Calendar,
  Clock,
  Check,
  CheckCircle2,
  Phone,
  Mail,
  MapPin,
  ChevronDown,
  ExternalLink,
  MessageSquare,
  Download,
  Search,
  Filter,
  X,
  Award,
  ShieldCheck,
  Copy,
  AlertCircle,
  Compass,
  Handshake,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useSocket, SOCKET_EVENTS } from '../../hooks/useSocket';
import {
  getMyProperties,
  deleteProperty,
  updateProperty,
  openPropertyForAgentApi,
  publishPropertyDirectApi,
  getPropertyAgentPerformanceApi,
  getMyInquiries,
  updateInquiryStatus,
  deleteInquiryApi,
  bulkDeleteInquiriesApi,
  replyToInquiryApi,
} from '../../services/propertyService';
import {
  getBuilderPartnerships,
  updatePartnershipStatus,
} from '../../services/partnershipService';
import { formatPhoneNumber } from '../../utils/formatters';
import { broadcastRealtimeSync, useRealtimeSync, SYNC_EVENTS } from '../../utils/realtimeSync';
import './BuilderDashboard.css';

// Lazy-loaded heavy modal
const AddPropertyModal = lazy(() => import('../../components/dashboard/AddPropertyModal'));
const KycVerificationModal = lazy(() => import('../../components/dashboard/KycVerificationModal'));
const BookingInvoiceModal = lazy(() => import('../../components/dashboard/BookingInvoiceModal'));

const OwnerDashboard = () => {
  const { user, accessToken, showToast, logout } = useAuth();
  const { on, off } = useSocket(accessToken);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabFromUrl = searchParams.get('tab');
  const validTabs = ['overview', 'listings', 'leads', 'visits', 'agents'];
  const [activeTab, setActiveTab] = useState(validTabs.includes(tabFromUrl) ? tabFromUrl : 'overview');

  useEffect(() => {
    if (tabFromUrl && validTabs.includes(tabFromUrl) && tabFromUrl !== activeTab) {
      setActiveTab(tabFromUrl);
    }
  }, [tabFromUrl]);

  const handleTabChange = (newTab) => {
    setActiveTab(newTab);
    setSearchParams({ tab: newTab });
  };

  const [enquiryTab, setEnquiryTab] = useState('all');

  // Properties state
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [propertySearch, setPropertySearch] = useState('');
  const [propertyStatusFilter, setPropertyStatusFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editProperty, setEditProperty] = useState(null);
  const [showKycModal, setShowKycModal] = useState(false);

  const handleOpenAddProperty = useCallback((propToEdit = null) => {
    if (propToEdit) {
      setEditProperty(propToEdit);
      setIsModalOpen(true);
      return;
    }

    // MANDATORY KYC CHECK: Owner must be verified by Admin before adding new property
    const ownerKyc = user?.roleKycVerification?.owner || (user?.role === 'owner' ? user?.kycVerification : null) || {};
    const kycStatus = ownerKyc?.status || 'unverified';
    if (kycStatus !== 'verified') {
      if (kycStatus === 'pending') {
        showToast('Your owner verification documents are under review by the Administrator.', 'info');
      } else if (kycStatus === 'rejected') {
        showToast(
          `Owner document verification rejected: ${ownerKyc?.rejectionReason || user?.kycVerification?.rejectionReason || 'Please re-upload clear documents.'}`,
          'error'
        );
      } else {
        showToast('Mandatory document verification required before adding properties. Please upload your owner documents.', 'warning');
      }
      setShowKycModal(true);
      return;
    }

    setEditProperty(null);
    setIsModalOpen(true);
  }, [user, showToast]);

  // Inquiries & Visits state
  const [inquiries, setInquiries] = useState([]);
  const [inqLoading, setInqLoading] = useState(true);
  const [leadSearch, setLeadSearch] = useState('');
  const [expandedInquiryId, setExpandedInquiryId] = useState(null);
  const [selectedInquiryIds, setSelectedInquiryIds] = useState([]);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [invoiceBookingId, setInvoiceBookingId] = useState(null);

  // Token Amount Modal State (Enable Booking feature)
  const [tokenModalVisit, setTokenModalVisit] = useState(null);
  const [tokenAmountInput, setTokenAmountInput] = useState('');
  const [savingTokenAmount, setSavingTokenAmount] = useState(false);

  // Reschedule Modal state
  const [rescheduleItem, setRescheduleItem] = useState(null);
  const [newVisitDate, setNewVisitDate] = useState('');
  const [newVisitTime, setNewVisitTime] = useState('');

  // Reply to Inquiry Modal state
  const [replyModalItem, setReplyModalItem] = useState(null);
  const [replyMessage, setReplyMessage] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Agent Partnerships & Broker Acquisition state
  const [partnerships, setPartnerships] = useState([]);
  const [partnershipsLoading, setPartnershipsLoading] = useState(false);
  const [partnershipStatusFilter, setPartnershipStatusFilter] = useState('all');
  const [partnershipSearch, setPartnershipSearch] = useState('');
  const [actionPartnershipId, setActionPartnershipId] = useState(null);
  const [rejectReasonModal, setRejectReasonModal] = useState(null);
  const [rejectionReasonText, setRejectionReasonText] = useState('');
  const [newRequestNotification, setNewRequestNotification] = useState(null);

  // Agent Performance Monitoring Modal State (Spec §10, §11)
  const [performanceModalProperty, setPerformanceModalProperty] = useState(null);
  const [agentPerformanceData, setAgentPerformanceData] = useState(null);
  const [performanceLoading, setPerformanceLoading] = useState(false);

  const fetchProperties = useCallback(async (isBackground = false) => {
    try {
      if (!isBackground) setLoading(true);
      const res = await getMyProperties();
      if (res.success) {
        setProperties((prev) => (isBackground && JSON.stringify(prev) === JSON.stringify(res.data) ? prev : res.data));
      }
    } catch (error) {
      console.error('Failed to fetch owner listings:', error);
    } finally {
      if (!isBackground) setLoading(false);
    }
  }, []);

  const fetchInquiries = useCallback(async (isBackground = false) => {
    try {
      if (!isBackground) setInqLoading(true);
      const res = await getMyInquiries();
      if (res.success) {
        setInquiries((prev) => (isBackground && JSON.stringify(prev) === JSON.stringify(res.data) ? prev : res.data));
      }
    } catch (error) {
      console.error('Failed to fetch owner inquiries:', error);
    } finally {
      if (!isBackground) setInqLoading(false);
    }
  }, []);

  const fetchPartnerships = useCallback(async (isBackground = false) => {
    try {
      if (!isBackground) setPartnershipsLoading(true);
      const res = await getBuilderPartnerships();
      if (res.success && Array.isArray(res.data)) {
        setPartnerships((prev) => (isBackground && JSON.stringify(prev) === JSON.stringify(res.data) ? prev : res.data));
      }
    } catch (error) {
      console.error('Failed to fetch agent requests:', error);
    } finally {
      if (!isBackground) setPartnershipsLoading(false);
    }
  }, []);

  // Real-time synchronization for inquiries, property listings, and agent partnerships
  useRealtimeSync(
    [SYNC_EVENTS.INQUIRIES, SYNC_EVENTS.PROPERTIES, SYNC_EVENTS.PARTNERSHIPS],
    () => {
      fetchProperties(true);
      fetchInquiries(true);
      fetchPartnerships(true);
    },
    { revalidateOnFocus: true, intervalMs: 15000 }
  );

  // Server-push Socket.io real-time events
  useEffect(() => {
    on(SOCKET_EVENTS.PARTNERSHIP_REQUEST_CREATED, (data) => {
      fetchPartnerships(true);
      setNewRequestNotification({
        agentName: data.agentName || 'Channel Partner',
        projectTitle: data.projectTitle || 'Your Property',
        projectId: data.projectId,
        partnershipId: data.partnershipId,
        date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        message: data.message || '',
      });
      showToast(`🤝 New Agent Request: ${data.agentName || 'An agent'} requested selling rights for "${data.projectTitle || 'your property'}"!`, 'info');
    });

    return () => {
      off(SOCKET_EVENTS.PARTNERSHIP_REQUEST_CREATED);
    };
  }, [on, off, fetchPartnerships, showToast]);

  useEffect(() => {
    fetchProperties(false);
    fetchInquiries(false);
    fetchPartnerships(false);
  }, [fetchProperties, fetchInquiries, fetchPartnerships]);

  const handleToggleAcquisition = async (property) => {
    const nextVal = !(property.allowAgentAcquisition || property.networkEnabled);
    try {
      const res = await updateProperty(property._id, {
        allowAgentAcquisition: nextVal,
        networkEnabled: nextVal,
      });
      if (res.success) {
        setProperties((prev) =>
          prev.map((p) =>
            p._id === property._id
              ? { ...p, allowAgentAcquisition: nextVal, networkEnabled: nextVal }
              : p
          )
        );
        broadcastRealtimeSync(SYNC_EVENTS.PROPERTIES, { action: 'updated', id: property._id });
        broadcastRealtimeSync(SYNC_EVENTS.PARTNERSHIPS, { action: 'acquisition_toggled', id: property._id });
        showToast(
          nextVal
            ? `Agent acquisition enabled for "${property.title}". Agents can now discover and request selling rights.`
            : `Agent acquisition disabled for "${property.title}". Hidden from agent discovery.`,
          'success'
        );
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update agent acquisition setting', 'error');
    }
  };

  const handleAcceptPartnership = async (partnershipId) => {
    try {
      setActionPartnershipId(partnershipId);
      const res = await updatePartnershipStatus(partnershipId, 'approved');
      if (res.success) {
        setPartnerships((prev) =>
          prev.map((item) => (item._id === partnershipId ? { ...item, ...res.data, status: 'approved' } : item))
        );
        broadcastRealtimeSync(SYNC_EVENTS.PARTNERSHIPS, { action: 'approved', partnershipId });
        showToast('Agent request approved! Authorized selling rights granted for this property.', 'success');
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to approve agent request', 'error');
    } finally {
      setActionPartnershipId(null);
    }
  };

  const handleRejectPartnership = async () => {
    if (!rejectReasonModal) return;
    const partnershipId = rejectReasonModal._id;
    try {
      setActionPartnershipId(partnershipId);
      const res = await updatePartnershipStatus(partnershipId, 'rejected');
      if (res.success) {
        setPartnerships((prev) =>
          prev.map((item) => (item._id === partnershipId ? { ...item, status: 'rejected' } : item))
        );
        broadcastRealtimeSync(SYNC_EVENTS.PARTNERSHIPS, { action: 'rejected', partnershipId });
        showToast('Agent request declined.', 'info');
        setRejectReasonModal(null);
        setRejectionReasonText('');
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to decline agent request', 'error');
    } finally {
      setActionPartnershipId(null);
    }
  };

  // Phase 4: Open Property For Agent Assignment (15-day window, hides property)
  const handleOpenForAgent = async (propertyId) => {
    try {
      const res = await openPropertyForAgentApi(propertyId);
      if (res.success) {
        showToast(res.message || 'Property opened for agent assignment! Visible to agents for 15 days.', 'success');
        await fetchProperties();
        broadcastRealtimeSync(SYNC_EVENTS.PROPERTIES, { action: 'opened_for_agent', id: propertyId });
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to open property for agent assignment', 'error');
    }
  };

  // Phase 4: Publish Directly without an agent
  const handlePublishDirect = async (propertyId) => {
    try {
      const res = await publishPropertyDirectApi(propertyId);
      if (res.success) {
        showToast(res.message || 'Property published directly on the public website!', 'success');
        await fetchProperties();
        broadcastRealtimeSync(SYNC_EVENTS.PROPERTIES, { action: 'published_direct', id: propertyId });
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to publish property directly', 'error');
    }
  };

  // Phase 4: View 8 Agent CRM Performance Metrics for Property
  const handleViewAgentPerformance = async (property) => {
    try {
      setPerformanceModalProperty(property);
      setPerformanceLoading(true);
      const res = await getPropertyAgentPerformanceApi(property._id);
      if (res.success && res.data) {
        setAgentPerformanceData(res.data);
      } else {
        setAgentPerformanceData(null);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load agent performance metrics', 'error');
      setAgentPerformanceData(null);
    } finally {
      setPerformanceLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this property listing?')) {
      try {
        const res = await deleteProperty(id);
        if (res.success) {
          broadcastRealtimeSync(SYNC_EVENTS.PROPERTIES, { action: 'deleted', id });
          showToast('Property deleted successfully', 'success');
          fetchProperties();
        }
      } catch (error) {
        showToast('Failed to delete property', 'error');
      }
    }
  };

  const handleToggleSelectInquiry = (id) => {
    setSelectedInquiryIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleSelectAllInquiries = (currentTabIds) => {
    const allSelected = currentTabIds.length > 0 && currentTabIds.every((id) => selectedInquiryIds.includes(id));
    if (allSelected) {
      setSelectedInquiryIds((prev) => prev.filter((id) => !currentTabIds.includes(id)));
    } else {
      setSelectedInquiryIds((prev) => Array.from(new Set([...prev, ...currentTabIds])));
    }
  };

  const handleDeleteSingleInquiry = async (id, e) => {
    if (e) e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this inquiry?')) return;
    try {
      const res = await deleteInquiryApi(id);
      if (res.success) {
        showToast('Inquiry deleted successfully', 'success');
        setInquiries((prev) => prev.filter((inq) => inq._id !== id));
        setSelectedInquiryIds((prev) => prev.filter((i) => i !== id));
        if (expandedInquiryId === id) setExpandedInquiryId(null);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete inquiry', 'error');
    }
  };

  const handleBulkDeleteInquiries = async () => {
    if (selectedInquiryIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to delete ${selectedInquiryIds.length} selected inquiries?`)) return;
    try {
      const res = await bulkDeleteInquiriesApi(selectedInquiryIds);
      if (res.success) {
        showToast(`Successfully deleted ${res.deletedCount || selectedInquiryIds.length} inquiries`, 'success');
        setInquiries((prev) => prev.filter((inq) => !selectedInquiryIds.includes(inq._id)));
        setSelectedInquiryIds([]);
        if (selectedInquiryIds.includes(expandedInquiryId)) setExpandedInquiryId(null);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete inquiries', 'error');
    }
  };

  const handleStatusChange = async (inquiryId, newStatus, extraData = {}) => {
    setActionLoadingId(inquiryId);
    try {
      const res = await updateInquiryStatus(inquiryId, newStatus, {
        notes: extraData.notes,
        visitDate: extraData.visitDate,
        visitTime: extraData.visitTime,
      });
      if (res.success) {
        broadcastRealtimeSync(SYNC_EVENTS.INQUIRIES, { action: 'status_updated', id: inquiryId, status: newStatus });
        setInquiries((prev) =>
          prev.map((inq) =>
            inq._id === inquiryId
              ? {
                  ...inq,
                  ...(res.data || {}),
                  property:
                    res.data?.property && typeof res.data.property === 'object'
                      ? res.data.property
                      : inq.property,
                  status: newStatus,
                  ...extraData,
                }
              : inq
          )
        );
        showToast(
          newStatus === 'closed'
            ? 'Site tour confirmed and marked completed!'
            : newStatus === 'visit'
            ? 'Site visit updated and scheduled!'
            : `Inquiry status updated to ${newStatus}`,
          'success'
        );
      }
    } catch (e) {
      showToast(e.response?.data?.message || 'Failed to update inquiry status', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleOpenReschedule = (visit) => {
    setRescheduleItem(visit);
    setNewVisitDate(visit.visitDate || '');
    setNewVisitTime(visit.visitTime || '');
  };

  const handleOpenEnableBooking = (visit) => {
    setTokenModalVisit(visit);
    setTokenAmountInput(visit.tokenAmount ? String(visit.tokenAmount) : '');
  };

  const handleSaveTokenAmount = async (e) => {
    if (e) e.preventDefault();
    if (!tokenModalVisit) return;
    const amount = Number(tokenAmountInput);
    if (!amount || isNaN(amount) || amount <= 0) {
      showToast('Please enter a valid positive token amount', 'error');
      return;
    }

    try {
      setSavingTokenAmount(true);
      const res = await updateInquiryStatus(tokenModalVisit._id, tokenModalVisit.status || 'closed', {
        tokenAmount: amount,
        bookingEnabled: true,
      });
      if (res.success) {
        showToast(`Token amount of ₹ ${amount.toLocaleString('en-IN')} set and booking enabled!`, 'success');
        setInquiries((prev) =>
          prev.map((inq) =>
            inq._id === tokenModalVisit._id
              ? {
                  ...inq,
                  tokenAmount: amount,
                  bookingEnabled: true,
                  ...(res.data || {}),
                }
              : inq
          )
        );
        broadcastRealtimeSync(SYNC_EVENTS.INQUIRIES, {
          action: 'token_amount_set',
          inquiryId: tokenModalVisit._id,
          tokenAmount: amount,
          bookingEnabled: true,
        });
        setTokenModalVisit(null);
        setTokenAmountInput('');
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to set token amount', 'error');
    } finally {
      setSavingTokenAmount(false);
    }
  };

  const handleRescheduleSubmit = async (e) => {
    e.preventDefault();
    if (!rescheduleItem || !newVisitDate || !newVisitTime) {
      showToast('Please select date and time for rescheduling', 'error');
      return;
    }
    await handleStatusChange(rescheduleItem._id, 'visit', {
      visitDate: newVisitDate,
      visitTime: newVisitTime,
    });
    setRescheduleItem(null);
    setNewVisitDate('');
    setNewVisitTime('');
  };

  // Send Email Response to Buyer Inquiry and auto-delete inquiry from portal & DB
  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!replyModalItem || !replyMessage.trim()) {
      showToast('Please enter your reply message', 'error');
      return;
    }

    setSendingReply(true);
    try {
      const res = await replyToInquiryApi(replyModalItem._id, replyMessage.trim());
      if (res.success) {
        setInquiries((prev) => prev.filter((i) => i._id !== replyModalItem._id));
        setSelectedInquiryIds((prev) => prev.filter((id) => id !== replyModalItem._id));
        showToast('Reply emailed to buyer and inquiry closed!', 'success');
        setReplyModalItem(null);
        setReplyMessage('');
        broadcastRealtimeSync(SYNC_EVENTS.INQUIRIES);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to send reply email', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  // CSV Inquiry Export
  const exportInquiriesCsv = () => {
    if (filteredInquiries.length === 0) {
      showToast('No inquiries available to export', 'info');
      return;
    }

    const headers = ['Buyer Name', 'Email', 'Property Title', 'Message', 'Date Received'];
    const rows = filteredInquiries.map((lead) => [
      `"${lead.name || ''}"`,
      `"${lead.email || ''}"`,
      `"${lead.property?.title || lead.propertyTitle || ''}"`,
      `"${(lead.message || '').replace(/"/g, '""')}"`,
      `"${new Date(lead.createdAt).toLocaleDateString()}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Property_Inquiries_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Inquiries CSV exported successfully!', 'success');
  };

  const formatTime = (dateStr) => {
    if (!dateStr) return 'Recent';
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    const hrs = Math.floor(mins / 60);
    const days = Math.floor(hrs / 24);
    if (mins < 2) return 'Just now';
    if (mins < 60) return `${mins} min ago`;
    if (hrs < 24) return `${hrs} hrs ago`;
    if (days === 1) return 'Yesterday';
    return `${days} days ago`;
  };

  const getInitials = (name) => {
    if (!name) return 'OW';
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  };

  // Separate Property Inquiries from Site Visit Bookings
  const propertyInquiries = inquiries.filter((e) => !e.visitRequested && e.status !== 'visit');
  const siteVisitsList = inquiries.filter((e) => e.visitRequested || e.status === 'visit');

  // Filtered inquiries strictly for Property Inquiries Tab (no site visits, no phone search)
  const filteredInquiries = propertyInquiries.filter((e) => {
    if (!leadSearch) return true;
    const q = leadSearch.toLowerCase();
    return (
      (e.name && e.name.toLowerCase().includes(q)) ||
      (e.email && e.email.toLowerCase().includes(q)) ||
      (e.property?.title && e.property.title.toLowerCase().includes(q)) ||
      (e.propertyTitle && e.propertyTitle.toLowerCase().includes(q)) ||
      (e.message && e.message.toLowerCase().includes(q))
    );
  });

  // Filtered properties
  const filteredProperties = properties
    .filter((p) => {
      if (propertyStatusFilter === 'all') return true;
      return p.status === propertyStatusFilter;
    })
    .filter((p) => {
      if (!propertySearch) return true;
      const q = propertySearch.toLowerCase();
      return (
        (p.title && p.title.toLowerCase().includes(q)) ||
        (p.location?.city && p.location.city.toLowerCase().includes(q)) ||
        (p.location?.address && p.location.address.toLowerCase().includes(q))
      );
    });

  const newCount = inquiries.filter((e) => e.status === 'new').length;
  const visitCount = siteVisitsList.length;
  const contactedCount = inquiries.filter((e) => e.status === 'contacted').length;
  const closedCount = inquiries.filter((e) => e.status === 'closed').length;

  const pendingPartnerships = partnerships.filter((p) => p.status === 'pending');
  const approvedPartnerships = partnerships.filter((p) => p.status === 'approved' || p.status === 'accepted');

  const filteredPartnerships = partnerships.filter((p) => {
    if (partnershipStatusFilter !== 'all') {
      if (partnershipStatusFilter === 'approved' && p.status !== 'approved' && p.status !== 'accepted') return false;
      if (partnershipStatusFilter === 'pending' && p.status !== 'pending') return false;
      if (partnershipStatusFilter === 'rejected' && p.status !== 'rejected') return false;
    }
    if (partnershipSearch.trim()) {
      const q = partnershipSearch.toLowerCase().trim();
      const agentName = (p.agent?.name || '').toLowerCase();
      const agency = (p.agent?.agencyName || p.agent?.agentProfile?.agencyName || '').toLowerCase();
      const propTitle = (p.project?.title || '').toLowerCase();
      if (!agentName.includes(q) && !agency.includes(q) && !propTitle.includes(q)) return false;
    }
    return true;
  });

  const totalViews = properties.reduce((acc, curr) => acc + (curr.visits || 0), 0);
  const initials = getInitials(user?.name);

  return (
    <div className="builder-wrapper">
      {/* SIDEBAR */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="logo-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>
              <polyline points="9 22 9 12 15 12 15 22"/>
            </svg>
          </div>
          <div>
            <div className="brand-text"><Link to="/">Estate<span>Xplorer</span></Link></div>
            <div className="role">Owner Portal</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section">
            <div className="nav-section-label">Main</div>
            <button
              className={`nav-item w-full text-left bg-transparent border-0 ${activeTab === 'overview' ? 'active' : ''}`}
              onClick={() => handleTabChange('overview')}
            >
              <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>
              Dashboard
            </button>
          </div>

          <div className="nav-section">
            <div className="nav-section-label">My Real Estate</div>
            <button
              className={`nav-item w-full text-left bg-transparent border-0 ${activeTab === 'listings' ? 'active' : ''}`}
              onClick={() => handleTabChange('listings')}
            >
              <Home size={18} />
              My Properties
              <span className="badge">{properties.length}</span>
            </button>
            <button
              className={`nav-item w-full text-left bg-transparent border-0 ${activeTab === 'leads' ? 'active' : ''}`}
              onClick={() => handleTabChange('leads')}
            >
              <Users size={18} />
              Property Inquiries
              <span className="badge">{propertyInquiries.length}</span>
            </button>
            <button
              className={`nav-item w-full text-left bg-transparent border-0 ${activeTab === 'visits' ? 'active' : ''}`}
              onClick={() => handleTabChange('visits')}
            >
              <Calendar size={18} />
              Site Visits
              {siteVisitsList.length > 0 && <span className="badge warning">{siteVisitsList.length}</span>}
            </button>
          </div>

          <div className="nav-section">
            <div className="nav-section-label">Broker &amp; Agent Network</div>
            <button
              className={`nav-item w-full text-left bg-transparent border-0 flex items-center justify-between ${activeTab === 'agents' ? 'active' : ''}`}
              onClick={() => handleTabChange('agents')}
            >
              <span className="flex items-center gap-2">
                <Handshake size={18} />
                <span>Agent Partners</span>
              </span>
              {pendingPartnerships.length > 0 ? (
                <span className="badge warning">{pendingPartnerships.length}</span>
              ) : approvedPartnerships.length > 0 ? (
                <span className="badge success">{approvedPartnerships.length}</span>
              ) : null}
            </button>
          </div>

          <div className="nav-section">
            <div className="nav-section-label">Account</div>
            <Link className="nav-item" to="/dashboard/profile">
              <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              Owner Profile
            </Link>
            <Link className="nav-item" to="/">
              <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0a1 1 0 01-1-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 01-1 1"/></svg>
              Homepage
            </Link>
            <Link className="nav-item" to="/listings">
              <Eye size={18} />
              Browse Market
            </Link>
            <button
              className="nav-item w-full text-left bg-transparent border-0"
              onClick={logout}
            >
              <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
              Sign Out
            </button>
          </div>
        </nav>

        <div className="sidebar-footer">
          <div className="builder-profile" onClick={() => navigate('/dashboard/profile')}>
            <div className="builder-avatar">{initials}</div>
            <div className="builder-info">
              <div className="builder-name">{user?.name}</div>
              <div className="builder-company">Property Owner</div>
            </div>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="main">
        {/* Topbar */}
        <header className="topbar">
          <div className="topbar-left">
            <h1 className="page-title">
              {activeTab === 'overview' && 'Owner Dashboard'}
              {activeTab === 'listings' && 'My Listed Properties'}
              {activeTab === 'leads' && 'Property Inquiries'}
              {activeTab === 'visits' && 'Site Visit Appointments'}
            </h1>
          </div>
          <div className="topbar-right flex items-center gap-2">
            {activeTab === 'leads' && (
              <button
                className="btn-secondary flex items-center gap-1.5 text-xs py-2 px-3"
                onClick={exportInquiriesCsv}
                title="Export Inquiries to CSV"
              >
                <Download size={14} /> Export CSV
              </button>
            )}
            <button
              className="btn-primary flex items-center gap-2"
              onClick={() => handleOpenAddProperty(null)}
            >
              <Plus size={16} /> Post New Property
            </button>
          </div>
        </header>

        <div className="content">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <>
              {/* Welcome Message */}
              <div style={{ marginBottom: '20px' }}>
                <p style={{ fontSize: '.92rem', color: 'var(--text-muted)' }}>
                  Welcome back, <strong style={{ color: 'var(--text)' }}>{user?.name}</strong> · Manage your direct resale and rental listings and respond to interested buyers.
                </p>
              </div>

              {/* 4 STATS CARDS */}
              <div className="stats-grid mb-6">
                <div className="stat-card cursor-pointer" onClick={() => handleTabChange('listings')}>
                  <div className="stat-header">
                    <div className="stat-icon blue">
                      <Home size={20} />
                    </div>
                    <span className="stat-trend up">Active</span>
                  </div>
                  <div className="stat-value">{loading ? '...' : properties.length}</div>
                  <div className="stat-label">Listed Properties</div>
                </div>

                <div className="stat-card cursor-pointer" onClick={() => handleTabChange('leads')}>
                  <div className="stat-header">
                    <div className="stat-icon emerald">
                      <Users size={20} />
                    </div>
                    <span className="stat-trend up">Active</span>
                  </div>
                  <div className="stat-value">{inqLoading ? '...' : propertyInquiries.length}</div>
                  <div className="stat-label">Property Inquiries</div>
                </div>

                <div className="stat-card cursor-pointer" onClick={() => handleTabChange('visits')}>
                  <div className="stat-header">
                    <div className="stat-icon orange">
                      <Calendar size={20} />
                    </div>
                    <span className="stat-trend up">{siteVisitsList.length} Tours</span>
                  </div>
                  <div className="stat-value">{inqLoading ? '...' : siteVisitsList.length}</div>
                  <div className="stat-label">Site Visits Requested</div>
                </div>

                <div className="stat-card">
                  <div className="stat-header">
                    <div className="stat-icon navy">
                      <Eye size={20} />
                    </div>
                    <span className="stat-trend up">Live</span>
                  </div>
                  <div className="stat-value">{totalViews}</div>
                  <div className="stat-label">Total Buyer Views</div>
                </div>

                <div className="stat-card cursor-pointer" onClick={() => handleTabChange('agents')}>
                  <div className="stat-header">
                    <div className="stat-icon purple">
                      <Handshake size={20} />
                    </div>
                    <span className="stat-trend up">{pendingPartnerships.length > 0 ? `${pendingPartnerships.length} Pending` : 'Network'}</span>
                  </div>
                  <div className="stat-value">{partnershipsLoading ? '...' : approvedPartnerships.length}</div>
                  <div className="stat-label">Agent Partners</div>
                </div>
              </div>

              {/* RECENT INQUIRIES (COMPACT SNAPSHOT) */}
              <div className="card mb-6">
                <div className="card-header flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <h2 className="card-title text-base font-bold text-slate-900">Recent Inquiries</h2>
                    <span className="text-xs text-muted">Latest prospective buyers asking about your properties</span>
                  </div>
                  <button
                    onClick={() => handleTabChange('leads')}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors"
                  >
                    View All ({propertyInquiries.length}) →
                  </button>
                </div>

                <div className="card-body p-3">
                  {inqLoading ? (
                    <div className="text-center py-6 text-xs text-slate-500">Loading inquiries...</div>
                  ) : propertyInquiries.length === 0 ? (
                    <div className="text-center py-8 text-xs text-slate-500">
                      No property inquiries yet. Direct questions from buyers will show up here.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {propertyInquiries.slice(0, 5).map((lead) => {
                        const isExpanded = expandedInquiryId === lead._id;
                        const isSelected = selectedInquiryIds.includes(lead._id);
                        const propTitle = lead.property?.title || lead.propertyTitle || 'Listing';

                        return (
                          <div
                            key={lead._id}
                            className={`py-2 px-2 rounded-lg transition-colors ${
                              isSelected ? 'bg-blue-50/50' : isExpanded ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3">
                              {/* Left: Checkbox + Avatar + Buyer & Listing Info */}
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => handleToggleSelectInquiry(lead._id)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                                />

                                <div className="w-7 h-7 rounded-full bg-blue-50 text-blue-700 font-bold text-[0.7rem] flex items-center justify-center shrink-0 border border-blue-100">
                                  {getInitials(lead.name)}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                    <span>{lead.name}</span>
                                    <span className="text-slate-300 font-normal">·</span>
                                    {lead.property?._id ? (
                                      <Link
                                        to={`/property/${lead.property._id}`}
                                        className="text-blue-600 hover:underline font-normal truncate max-w-[200px]"
                                        title={propTitle}
                                      >
                                        {propTitle}
                                      </Link>
                                    ) : (
                                      <span className="text-slate-600 font-normal truncate max-w-[200px]" title={propTitle}>
                                        {propTitle}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[0.7rem] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                                    <Mail size={11} className="text-slate-400 shrink-0" />
                                    <span className="truncate">{lead.email}</span>
                                  </div>
                                </div>
                              </div>

                              {/* Right: Time + Reply + View + Delete */}
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[0.68rem] text-slate-400 hidden sm:inline">
                                  {formatTime(lead.createdAt)}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyModalItem(lead);
                                    setReplyMessage('');
                                  }}
                                  className="px-2.5 py-1 rounded-md text-[0.68rem] font-semibold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1 transition-colors cursor-pointer shadow-xs whitespace-nowrap shrink-0"
                                  title="Reply via Email"
                                >
                                  <Mail size={11} className="shrink-0" />
                                  <span className="whitespace-nowrap">Reply</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setExpandedInquiryId(isExpanded ? null : lead._id)}
                                  className="px-2 py-1 rounded text-[0.68rem] font-medium bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <Eye size={11} />
                                  <span>{isExpanded ? 'Hide' : 'View'}</span>
                                </button>

                                <button
                                  type="button"
                                  title="Delete Inquiry"
                                  onClick={(e) => handleDeleteSingleInquiry(lead._id, e)}
                                  className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>

                            {/* Collapsible Row Details */}
                            {isExpanded && (
                              <div className="mt-2 pt-2 border-t border-slate-100 bg-slate-50/80 p-3 rounded text-xs space-y-2">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[0.75rem]">
                                  <div>
                                    <span className="text-slate-500 font-medium">Buyer:</span>{' '}
                                    <span className="font-semibold text-slate-900">{lead.name}</span>
                                  </div>
                                  <div>
                                    <span className="text-slate-500 font-medium">Property:</span>{' '}
                                    <span className="font-semibold text-slate-900">{propTitle}</span>
                                  </div>
                                  {lead.message && (
                                    <div className="col-span-full bg-white p-2 rounded border border-slate-200 text-slate-700 italic">
                                      "{lead.message}"
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyModalItem(lead);
                                      setReplyMessage('');
                                    }}
                                    className="px-2.5 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 text-[0.7rem] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                  >
                                    <Mail size={10} /> Reply via Email
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* MY PROPERTIES SNAPSHOT */}
              <div className="card">
                <div className="card-header flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <h2 className="card-title text-base font-bold text-slate-900">Featured Properties ({properties.length})</h2>
                    <span className="text-xs text-muted">Quick preview of your direct listings</span>
                  </div>
                  <button
                    onClick={() => handleTabChange('listings')}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors"
                  >
                    View All Properties →
                  </button>
                </div>

                <div className="card-body p-4">
                  {loading ? (
                    <p className="text-muted text-xs p-4">Loading properties...</p>
                  ) : properties.length === 0 ? (
                    <div className="text-center py-8">
                      <Home size={36} className="mx-auto text-slate-400 mb-2" />
                      <h4 className="font-bold text-navy text-sm mb-1">No properties listed yet</h4>
                      <p className="text-muted text-xs max-w-sm mx-auto mb-3">
                        Post your flat, villa, or plot to receive direct inquiries from verified buyers.
                      </p>
                      <button
                        className="btn-primary text-xs py-1.5 px-3 inline-flex items-center gap-1"
                        onClick={() => handleOpenAddProperty(null)}
                      >
                        <Plus size={14} /> Post Property
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {properties.slice(0, 3).map((property) => (
                        <div key={property._id} className="border border-slate-200 rounded-xl overflow-hidden hover:shadow-xs transition-all bg-white flex flex-col justify-between">
                          <div>
                            <div className="h-32 bg-slate-100 relative overflow-hidden">
                              <img
                                src={property.images?.[0] || 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?q=80&w=600&auto=format&fit=crop'}
                                alt={property.title}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute top-2 right-2 bg-white/90 backdrop-blur-xs text-[0.65rem] font-bold px-2 py-0.5 rounded shadow-xs text-slate-800">
                                {property.statusLabel || (property.status === 'ready' ? 'Ready' : 'Under Const.')}
                              </span>
                            </div>
                            <div className="p-3">
                              <h4 className="font-bold text-xs text-slate-900 truncate mb-1" title={property.title}>{property.title}</h4>
                              <p className="text-[0.72rem] text-slate-500 truncate mb-1">
                                <MapPin size={10} className="inline mr-1" />
                                {property.location?.city || property.location?.address || 'India'}
                              </p>
                              <div className="text-xs font-bold text-blue-700">
                                {property.priceDisplay || `₹ ${(property.price || 0).toLocaleString('en-IN')}`}
                              </div>
                            </div>
                          </div>

                          <div className="px-3 py-2 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs">
                            <Link to={`/property/${property._id}`} className="text-blue-600 hover:underline text-[0.72rem] font-semibold">
                              View Live →
                            </Link>
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => {
                                  setEditProperty(property);
                                  setIsModalOpen(true);
                                }}
                                className="p-1 text-slate-500 hover:text-blue-600 rounded"
                                title="Edit"
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                onClick={() => handleDelete(property._id)}
                                className="p-1 text-slate-500 hover:text-red-600 rounded"
                                title="Delete"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* TAB 2: MY PROPERTIES */}
          {activeTab === 'listings' && (
            <div className="card">
              <div className="card-header flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="card-title text-base font-bold text-slate-900">
                    My Properties for Sale / Rent ({filteredProperties.length})
                  </h2>
                  <span className="text-xs text-muted">All active property listings published directly by you</span>
                </div>

                {/* Filter and Search Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search title or city..."
                      value={propertySearch}
                      onChange={(e) => setPropertySearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-48 focus:outline-hidden focus:border-blue-500"
                    />
                  </div>

                  <select
                    value={propertyStatusFilter}
                    onChange={(e) => setPropertyStatusFilter(e.target.value)}
                    className="py-1.5 px-2.5 rounded-lg border border-slate-200 text-xs font-medium cursor-pointer"
                  >
                    <option value="all">All Status</option>
                    <option value="ready">Ready to Move</option>
                    <option value="uc">Under Construction</option>
                    <option value="upcoming">New Launch</option>
                  </select>

                  <button
                    className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5"
                    onClick={() => handleOpenAddProperty(null)}
                  >
                    <Plus size={14} /> Post Property
                  </button>
                </div>
              </div>

              <div className="card-body p-4">
                {loading ? (
                  <p className="text-muted text-xs p-6">Loading properties...</p>
                ) : filteredProperties.length === 0 ? (
                  <div className="text-center py-12 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                    <Home size={36} className="mx-auto text-slate-400 mb-2" />
                    <h4 className="font-bold text-navy text-sm mb-1">No matching properties found</h4>
                    <p className="text-muted text-xs max-w-sm mx-auto mb-4">
                      {propertySearch || propertyStatusFilter !== 'all'
                        ? 'Try adjusting your search query or status filter.'
                        : 'Post your direct listings to start receiving inquiries and tour requests.'}
                    </p>
                    <button
                      className="btn-primary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
                      onClick={() => handleOpenAddProperty(null)}
                    >
                      <Plus size={14} /> Post New Property
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredProperties.map((property) => (
                      <div className="border border-slate-200 rounded-xl overflow-hidden hover:shadow-xs transition-all bg-white flex flex-col justify-between" key={property._id}>
                        <div>
                          <div className="h-40 bg-slate-100 relative overflow-hidden">
                            <img
                              src={property.images?.[0] || 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?q=80&w=600&auto=format&fit=crop'}
                              alt={property.title}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute top-2 right-2 bg-white/90 backdrop-blur-xs text-[0.68rem] font-bold px-2 py-0.5 rounded shadow-xs text-slate-800">
                              {property.statusLabel || (property.status === 'ready' ? 'Ready' : 'Under Const.')}
                            </span>
                          </div>

                          <div className="p-3.5">
                            <h4 className="font-bold text-sm text-slate-900 truncate mb-1" title={property.title}>{property.title}</h4>
                            <p className="text-xs text-slate-500 truncate mb-2">
                              <MapPin size={11} className="inline mr-1 text-slate-400" />
                              {property.location?.address}, {property.location?.city}
                            </p>

                            <div className="font-bold text-blue-700 text-sm mb-2.5">
                              {property.priceDisplay || `₹ ${(property.price || 0).toLocaleString('en-IN')}`}
                            </div>

                            <div className="grid grid-cols-3 gap-1 py-2 px-2 bg-slate-50 rounded-lg text-center text-[0.68rem] text-slate-600 border border-slate-100">
                              <div>
                                <span className="block font-bold text-slate-800">{property.bhk ? `${property.bhk} BHK` : property.type || 'Property'}</span>
                                <span className="text-[0.62rem] text-slate-400">Type</span>
                              </div>
                              <div>
                                <span className="block font-bold text-slate-800">{property.area ? `${property.area} sqft` : '—'}</span>
                                <span className="text-[0.62rem] text-slate-400">Area</span>
                              </div>
                              <div>
                                <span className="block font-bold text-slate-800">{property.visits || 0}</span>
                                <span className="text-[0.62rem] text-slate-400">Views</span>
                              </div>
                            </div>

                            {/* Agent Workflow Status Badge & Action Controls (Spec §1, §3, §4, §10, §11) */}
                            <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-col gap-2 text-xs">
                              <div className="flex items-center justify-between gap-1.5 flex-wrap">
                                <span className="text-[11px] font-semibold text-slate-600">Workflow Status:</span>
                                {property.publishingStatus === 'open_for_agent' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                    <Clock size={11} /> Open for Agents ({property.agentAssignmentExpiresAt ? Math.max(0, Math.ceil((new Date(property.agentAssignmentExpiresAt) - new Date()) / (1000 * 60 * 60 * 24))) : 15}d left)
                                  </span>
                                ) : property.publishingStatus === 'published_with_agent' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                    <ShieldCheck size={11} /> Assigned: {property.assignedAgent?.name || 'Agent Partner'}
                                  </span>
                                ) : property.publishingStatus === 'published_direct' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-300">
                                    <Home size={11} /> Published Directly
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
                                    In Inventory (Hidden)
                                  </span>
                                )}
                              </div>

                              {/* Action Buttons based on publishing status */}
                              <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-200/60">
                                {(!property.publishingStatus || property.publishingStatus === 'in_inventory') && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenForAgent(property._id)}
                                      className="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                                    >
                                      <Clock size={11} /> Open for Agent Assignment
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handlePublishDirect(property._id)}
                                      className="px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                                    >
                                      <Home size={11} /> Publish Directly
                                    </button>
                                  </>
                                )}

                                {property.publishingStatus === 'open_for_agent' && (
                                  <button
                                    type="button"
                                    onClick={() => handlePublishDirect(property._id)}
                                    className="px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                                  >
                                    <Home size={11} /> Publish Directly Now
                                  </button>
                                )}

                                {property.publishingStatus === 'published_direct' && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenForAgent(property._id)}
                                    className="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                                  >
                                    <Clock size={11} /> Re-open for Agent Assignment
                                  </button>
                                )}

                                {property.publishingStatus === 'published_with_agent' && (
                                  <button
                                    type="button"
                                    onClick={() => handleViewAgentPerformance(property)}
                                    className="px-2 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                                  >
                                    <ShieldCheck size={11} /> Agent Performance
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="px-3.5 py-2.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs">
                          <Link
                            to={`/property/${property._id}`}
                            className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1"
                          >
                            View Live <ExternalLink size={11} />
                          </Link>

                          <div className="flex items-center gap-1.5">
                            <button
                              className="p-1.5 text-blue-600 hover:bg-blue-50 border border-slate-200 rounded transition-colors"
                              title="Edit Property"
                              onClick={() => {
                                setEditProperty(property);
                                setIsModalOpen(true);
                              }}
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              className="p-1.5 text-red-500 hover:bg-red-50 border border-slate-200 rounded transition-colors"
                              title="Delete Property"
                              onClick={() => handleDelete(property._id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: PROPERTY INQUIRIES */}
          {activeTab === 'leads' && (
            <div className="card">
              <div className="card-header flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <MessageSquare size={18} className="text-blue-600" />
                  <h2 className="card-title text-base font-bold text-slate-900 !mb-0">
                    Property Inquiries ({filteredInquiries.length})
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search buyer name, email, property..."
                      value={leadSearch}
                      onChange={(e) => setLeadSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-56 focus:outline-hidden focus:border-blue-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={exportInquiriesCsv}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Download size={13} /> Export CSV
                  </button>
                </div>
              </div>

              <div className="card-body p-4">
                {inqLoading ? (
                  <div className="text-center py-8 text-xs text-slate-500">Loading property inquiries...</div>
                ) : filteredInquiries.length === 0 ? (
                  <div className="text-center py-10 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                    <MessageSquare size={36} className="text-slate-400 mx-auto mb-2" />
                    <p className="text-sm font-bold text-slate-700">No property inquiries found</p>
                    <span className="text-xs text-slate-400 mt-1 block">
                      When prospective buyers message you about your properties, they will show up here.
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {/* Bulk Selection Bar */}
                    {selectedInquiryIds.length > 0 && (
                      <div className="flex items-center justify-between px-3.5 py-2 bg-blue-50/70 border border-blue-200 rounded-xl text-xs">
                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={
                                filteredInquiries.length > 0 &&
                                filteredInquiries.every((i) => selectedInquiryIds.includes(i._id))
                              }
                              onChange={() => handleSelectAllInquiries(filteredInquiries.map((i) => i._id))}
                              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                            <span>Select All ({filteredInquiries.length})</span>
                          </label>
                          <span className="font-bold text-blue-700 bg-blue-100 border border-blue-200 px-2 py-0.5 rounded-full text-[0.68rem]">
                            {selectedInquiryIds.length} Selected
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={handleBulkDeleteInquiries}
                          className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                        >
                          <Trash2 size={13} />
                          <span>Delete Selected ({selectedInquiryIds.length})</span>
                        </button>
                      </div>
                    )}

                    {/* Inquiry Table */}
                    <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 uppercase text-[0.68rem] tracking-wider bg-slate-50">
                            <th className="py-3 px-3 w-8">
                              <input
                                type="checkbox"
                                checked={
                                  filteredInquiries.length > 0 &&
                                  filteredInquiries.every((i) => selectedInquiryIds.includes(i._id))
                                }
                                onChange={() => handleSelectAllInquiries(filteredInquiries.map((i) => i._id))}
                                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                              />
                            </th>
                            <th className="py-3 px-3 whitespace-nowrap">Buyer Contact</th>
                            <th className="py-3 px-3 whitespace-nowrap">Inquired Property</th>
                            <th className="py-3 px-3 min-w-[200px]">Inquiry Message</th>
                            <th className="py-3 px-3 whitespace-nowrap">Received</th>
                            <th className="py-3 px-3 text-right whitespace-nowrap">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredInquiries.map((lead) => {
                            const isSelected = selectedInquiryIds.includes(lead._id);
                            return (
                              <tr
                                key={lead._id}
                                className={`transition-colors ${
                                  isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'
                                }`}
                              >
                                <td className="py-3 px-3">
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => handleToggleSelectInquiry(lead._id)}
                                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                  />
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <div className="font-bold text-slate-900">{lead.name}</div>
                                  <div className="text-[0.72rem] text-slate-500 flex items-center gap-1 mt-0.5">
                                    <Mail size={11} className="text-slate-400 shrink-0" />
                                    <a href={`mailto:${lead.email}`} className="hover:text-blue-600 hover:underline">{lead.email}</a>
                                  </div>
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5 font-semibold text-slate-800 whitespace-nowrap">
                                    <span>{lead.property?.title || lead.propertyTitle || 'Listing'}</span>
                                    {lead.property?.location?.city && (
                                      <span className="text-[0.72rem] text-slate-400 font-normal">
                                        · {lead.property.location.city}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-slate-700 min-w-[200px] max-w-md">
                                  <div className="text-xs leading-relaxed">
                                    {lead.message || '—'}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-slate-500 whitespace-nowrap">
                                  {new Date(lead.createdAt).toLocaleDateString()}
                                </td>
                                <td className="py-3 px-3 text-right whitespace-nowrap">
                                  <div className="flex items-center justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReplyModalItem(lead);
                                        setReplyMessage('');
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition-colors shadow-xs cursor-pointer whitespace-nowrap shrink-0"
                                      title="Reply to buyer via Email"
                                    >
                                      <Mail size={12} className="shrink-0" />
                                      <span className="whitespace-nowrap">Reply via Email</span>
                                    </button>
                                    <button
                                      type="button"
                                      title="Delete Inquiry"
                                      onClick={(e) => handleDeleteSingleInquiry(lead._id, e)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: SITE VISITS */}
          {activeTab === 'visits' && (
            <div className="card">
              <div className="card-header pb-3 border-b border-slate-100 mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Calendar size={18} className="text-amber-600" />
                  <h2 className="card-title text-base font-bold text-slate-900">
                    Site Visit Appointments ({siteVisitsList.length})
                  </h2>
                </div>
                <span className="text-xs text-muted">Manage buyer property tour schedules</span>
              </div>

              <div className="card-body p-4">
                {siteVisitsList.length === 0 ? (
                  <div className="text-center py-12 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                    <Calendar size={36} className="text-slate-400 mx-auto mb-2" />
                    <p className="text-sm font-bold text-slate-700">No scheduled site visits</p>
                    <p className="text-xs text-slate-500 mt-1">
                      When prospective buyers request tours on your listed properties, they will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="max-h-[640px] overflow-y-auto modal-scroll pr-1">
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {siteVisitsList.map((visit) => {
                          const isClosed = visit.status === 'closed';
                          const propTitle = visit.property?.title || visit.propertyTitle || 'Property Listing';
                          return (
                            <div
                              key={visit._id}
                              className={`p-4 bg-white border rounded-xl shadow-xs transition-all flex flex-col justify-between ${
                                isClosed ? 'border-emerald-200 bg-emerald-50/10' : 'border-slate-200 hover:border-amber-300'
                              }`}
                            >
                              <div>
                                <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 mb-3">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[0.68rem] font-bold flex items-center gap-1 ${
                                        isClosed ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      <Clock size={11} /> {visit.visitDate || 'Date Requested'} · {visit.visitTime || 'Slot TBD'}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    {isClosed && (
                                      <span className="px-1.5 py-0.2 rounded text-[0.62rem] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        Done
                                      </span>
                                    )}
                                    <span className="text-[0.68rem] text-slate-400">
                                      {new Date(visit.createdAt).toLocaleDateString()}
                                    </span>
                                  </div>
                                </div>

                                <h4 className="font-bold text-sm text-slate-900 mb-1">{visit.name}</h4>
                                <div className="text-xs text-slate-600 font-medium mb-1.5 flex items-center gap-1">
                                  <span className="text-slate-400">Property:</span>
                                  {visit.property?._id ? (
                                    <Link
                                      to={`/property/${visit.property._id}`}
                                      className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1 truncate"
                                    >
                                      {propTitle}
                                      <ExternalLink size={10} />
                                    </Link>
                                  ) : (
                                    <span className="font-semibold text-slate-800 truncate">{propTitle}</span>
                                  )}
                                </div>

                                <div className="text-[0.72rem] text-slate-500 space-y-1 mb-3">
                                  {visit.phone && (
                                    <div>
                                      <a href={`tel:${visit.phone.replace(/\s+/g, '')}`} className="hover:text-emerald-700 hover:underline inline-flex items-center gap-1.5 text-slate-600">
                                        <Phone size={12} className="text-slate-400 shrink-0" /> {formatPhoneNumber(visit.phone)}
                                      </a>
                                    </div>
                                  )}
                                  {visit.email && (
                                    <div>
                                      <a href={`mailto:${visit.email}`} className="hover:text-blue-700 hover:underline inline-flex items-center gap-1.5 text-slate-600 truncate max-w-full">
                                        <Mail size={12} className="text-slate-400 shrink-0" /> {visit.email}
                                      </a>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                {isClosed ? (
                                  <>
                                    <div className="flex-1 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center justify-center gap-1">
                                      <Check size={12} className="text-emerald-600" /> Completed
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEnableBooking(visit)}
                                      className="py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs flex items-center gap-1"
                                      title="Set or update token amount to enable booking for buyer"
                                    >
                                      {visit.tokenAmount > 0 ? `Token: ₹ ${Number(visit.tokenAmount).toLocaleString('en-IN')}` : 'Enable Booking'}
                                    </button>
                                    {(visit.tokenPaymentStatus === 'paid' || visit.lifecycleStage === 'token_paid' || (visit.bookingRef && visit.tokenPaymentStatus !== 'unpaid')) ? (
                                      <button
                                        type="button"
                                        onClick={() => setInvoiceBookingId(visit.bookingRef ? (typeof visit.bookingRef === 'object' ? visit.bookingRef._id : visit.bookingRef) : visit._id)}
                                        className="py-1.5 px-3 rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-700 text-xs font-bold transition-colors cursor-pointer"
                                      >
                                        Invoice
                                      </button>
                                    ) : null}
                                    <button
                                      type="button"
                                      title="Delete Site Visit"
                                      onClick={(e) => handleDeleteSingleInquiry(visit._id, e)}
                                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 border border-red-200 transition-colors cursor-pointer shrink-0"
                                    >
                                      <Trash2 size={14} className="text-red-600" />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      onClick={() => handleStatusChange(visit._id, 'closed')}
                                      disabled={actionLoadingId === visit._id}
                                      className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer"
                                    >
                                      <Check size={12} /> {actionLoadingId === visit._id ? 'Updating...' : 'Confirm & Done'}
                                    </button>
                                    <button
                                      onClick={() => handleOpenReschedule(visit)}
                                      disabled={actionLoadingId === visit._id}
                                      className="py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                                    >
                                      Reschedule
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: AGENT PARTNERS & SELLING RIGHTS */}
          {activeTab === 'agents' && (
            <div className="section-card">
              <div className="section-header pb-3 border-b border-border mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Handshake size={18} className="text-purple-600" />
                    <h3 className="section-title !mb-0">
                      Agent Partners &amp; Selling Rights ({filteredPartnerships.length})
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Review and authorize licensed Channel Partner Agents to market and sell your properties. Approved agents receive unique tracking links to bring you qualified buyers.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      value={partnershipSearch}
                      onChange={(e) => setPartnershipSearch(e.target.value)}
                      placeholder="Search agent or property..."
                      className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 w-52"
                    />
                  </div>

                  <select
                    value={partnershipStatusFilter}
                    onChange={(e) => setPartnershipStatusFilter(e.target.value)}
                    className="text-xs py-1.5 px-2.5 border border-slate-300 rounded-lg bg-white focus:outline-none"
                  >
                    <option value="all">All Requests ({partnerships.length})</option>
                    <option value="pending">Pending Approval ({pendingPartnerships.length})</option>
                    <option value="approved">Active Partners ({approvedPartnerships.length})</option>
                    <option value="rejected">Declined</option>
                  </select>
                </div>
              </div>

              {/* Property Acquisition Controls Banner */}
              <div className="mb-4 p-4 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-100 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                    <ShieldCheck size={15} className="text-blue-600" />
                    Broker Representation Network
                  </h4>
                  <p className="text-[11px] text-blue-700 mt-0.5">
                    Allow trusted brokers and agents to represent your property. You can enable or disable agent discovery anytime on your listings.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleTabChange('listings')}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition-colors shadow-xs shrink-0 inline-flex items-center gap-1.5"
                >
                  <Home size={13} /> Manage Property Settings
                </button>
              </div>

              <div className="section-body">
                {partnershipsLoading ? (
                  <div className="text-center py-12 text-slate-500 text-xs">
                    <span className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin inline-block mr-2" />
                    Loading agent partner requests...
                  </div>
                ) : filteredPartnerships.length === 0 ? (
                  <div className="text-center py-12 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                    <Award size={36} className="text-slate-400 mx-auto mb-2" />
                    <p className="text-sm font-bold text-slate-700">No agent requests found</p>
                    <p className="text-xs text-slate-500 mt-1 mb-4">
                      {partnerships.length === 0
                        ? 'Make sure "Allow Agent Acquisition" is turned ON on your properties so agents can discover and apply to represent them.'
                        : 'No agent partnerships match your current filter.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredPartnerships.map((item) => {
                      const agent = item.agent || {};
                      const property = item.project || {};
                      const isApproved = item.status === 'approved' || item.status === 'accepted';
                      const isPending = item.status === 'pending';
                      const isRejected = item.status === 'rejected';

                      return (
                        <div
                          key={item._id}
                          className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs hover:border-slate-300 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                        >
                          {/* Agent Info & Target Property */}
                          <div className="flex items-start gap-3.5 min-w-0 flex-1">
                            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs">
                              {getInitials(agent.name)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                <h4 className="font-bold text-sm text-slate-900 truncate">
                                  {agent.name || 'Channel Partner'}
                                </h4>
                                {agent.agencyName && (
                                  <span className="text-xs text-slate-500 font-medium">
                                    · {agent.agencyName}
                                  </span>
                                )}
                                {isApproved && (
                                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                                    <CheckCircle2 size={11} /> Authorized Partner
                                  </span>
                                )}
                                {isPending && (
                                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1">
                                    <Clock size={11} /> Needs Review
                                  </span>
                                )}
                                {isRejected && (
                                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 flex items-center gap-1">
                                    <X size={11} /> Request Declined
                                  </span>
                                )}
                              </div>

                              <div className="text-xs text-slate-600 flex items-center gap-3 mb-1.5 flex-wrap">
                                {agent.phone && (
                                  <span className="flex items-center gap-1">
                                    <Phone size={11} className="text-slate-400" />
                                    {formatPhoneNumber(agent.phone)}
                                  </span>
                                )}
                                {agent.email && (
                                  <span className="flex items-center gap-1">
                                    <Mail size={11} className="text-slate-400" />
                                    {agent.email}
                                  </span>
                                )}
                                {agent.reraNumber && (
                                  <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                                    RERA: {agent.reraNumber}
                                  </span>
                                )}
                              </div>

                              <div className="text-xs text-slate-700 font-medium bg-slate-50 p-2 rounded-xl border border-slate-100 mb-1">
                                <span className="text-slate-400 font-normal">Requested for Property: </span>
                                <strong className="text-slate-900">{property.title || 'Your Property'}</strong>
                                {item.notes && (
                                  <div className="mt-1 text-[11px] text-slate-600 italic">
                                    &ldquo;{item.notes}&rdquo;
                                  </div>
                                )}
                              </div>

                              {isApproved && (
                                <div className="text-[11px] text-emerald-800 font-bold flex items-center gap-1 mt-1">
                                  <Award size={12} />
                                  <span>Agent Tracking Code: </span>
                                  <code className="bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 text-emerald-900 font-mono text-[11px]">
                                    {item.agentCode}
                                  </code>
                                  <span className="text-slate-400 ml-1">· Commission: {item.commissionRate || 2.5}%</span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Actions */}
                          <div className="shrink-0 flex items-center gap-2">
                            {isPending ? (
                              <>
                                <button
                                  type="button"
                                  disabled={actionPartnershipId === item._id}
                                  onClick={() => handleAcceptPartnership(item._id)}
                                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <Check size={14} />
                                  <span>{actionPartnershipId === item._id ? 'Approving...' : 'Approve Agent'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={actionPartnershipId === item._id}
                                  onClick={() => setRejectReasonModal(item)}
                                  className="px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 text-slate-700 font-bold text-xs transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <X size={14} />
                                  <span>Decline</span>
                                </button>
                              </>
                            ) : isApproved ? (
                              <button
                                type="button"
                                disabled={actionPartnershipId === item._id}
                                onClick={() => setRejectReasonModal(item)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-500 font-medium text-xs transition-colors cursor-pointer"
                              >
                                Revoke Selling Rights
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={actionPartnershipId === item._id}
                                onClick={() => handleAcceptPartnership(item._id)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-xs border border-emerald-200 transition-colors cursor-pointer"
                              >
                                Re-approve Agent
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Reschedule Visit Modal */}
      {rescheduleItem && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 text-left">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <h4 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <Calendar size={18} className="text-amber-600" /> Reschedule Site Visit
              </h4>
              <button
                onClick={() => setRescheduleItem(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-slate-600 mb-4">
              Update the site visit appointment for <strong>{rescheduleItem.name}</strong> for{' '}
              <strong>{rescheduleItem.property?.title || rescheduleItem.propertyTitle}</strong>.
            </p>

            <form onSubmit={handleRescheduleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select New Date
                </label>
                <input
                  type="date"
                  required
                  min={new Date().toISOString().split('T')[0]}
                  value={newVisitDate}
                  onChange={(e) => setNewVisitDate(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-200 text-xs text-slate-800 focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Time Slot
                </label>
                <select
                  required
                  value={newVisitTime}
                  onChange={(e) => setNewVisitTime(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-200 text-xs text-slate-800 focus:outline-hidden focus:border-blue-500 cursor-pointer"
                >
                  <option value="">-- Choose preferred time slot --</option>
                  <option value="10:00 AM - 12:00 PM">10:00 AM - 12:00 PM (Morning)</option>
                  <option value="12:00 PM - 02:00 PM">12:00 PM - 02:00 PM (Afternoon)</option>
                  <option value="02:00 PM - 04:00 PM">02:00 PM - 04:00 PM (Late Afternoon)</option>
                  <option value="04:00 PM - 06:00 PM">04:00 PM - 06:00 PM (Evening)</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRescheduleItem(null)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoadingId === rescheduleItem._id}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs disabled:opacity-50"
                >
                  {actionLoadingId === rescheduleItem._id ? 'Saving...' : 'Confirm Reschedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reply to Buyer Inquiry Modal */}
      {replyModalItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 text-left animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <h4 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <Mail size={18} className="text-blue-600" /> Reply to Buyer Inquiry
              </h4>
              <button
                type="button"
                onClick={() => {
                  setReplyModalItem(null);
                  setReplyMessage('');
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Buyer & Property Context Card */}
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/80 mb-4 space-y-1.5 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-1">
                <div>
                  <span className="text-slate-500">Buyer:</span>{' '}
                  <strong className="text-slate-900">{replyModalItem.name}</strong>{' '}
                  <span className="text-slate-500">&lt;{replyModalItem.email}&gt;</span>
                </div>
              </div>
              <div>
                <span className="text-slate-500">Property:</span>{' '}
                <strong className="text-blue-700">
                  {replyModalItem.property?.title || replyModalItem.propertyTitle || 'Property Listing'}
                </strong>
                {replyModalItem.property?.location?.city && (
                  <span className="text-slate-500"> · {replyModalItem.property.location.city}</span>
                )}
              </div>
              {replyModalItem.message && (
                <div className="pt-1.5 border-t border-slate-200/60 text-[0.75rem] text-slate-700">
                  <span className="text-slate-500 font-medium">Inquiry Message:</span>
                  <div className="italic bg-white p-2 rounded-lg border border-slate-200 mt-1">
                    &ldquo;{replyModalItem.message}&rdquo;
                  </div>
                </div>
              )}
            </div>

            {/* Reply Form */}
            <form onSubmit={handleSendReply} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Your Email Response <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={4}
                  required
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  placeholder={`Write your answer or pricing/property details here... It will be emailed directly to ${replyModalItem.email}.`}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 placeholder:text-slate-400 resize-y"
                  disabled={sendingReply}
                  autoFocus
                />
              </div>

              <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-100 flex items-start gap-2 text-[0.72rem] text-blue-900">
                <CheckCircle2 size={14} className="text-blue-600 shrink-0 mt-0.5" />
                <span>
                  Once sent, this answer will be emailed to <strong>{replyModalItem.email}</strong> and this inquiry will automatically be marked resolved and deleted from your portal.
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setReplyModalItem(null);
                    setReplyMessage('');
                  }}
                  disabled={sendingReply}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingReply || !replyMessage.trim()}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  {sendingReply ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Sending Email...</span>
                    </>
                  ) : (
                    <>
                      <Mail size={13} />
                      <span>Send Email Response</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Property Modal */}
      {isModalOpen && (
        <Suspense fallback={null}>
          <AddPropertyModal
            isOpen={isModalOpen}
            onClose={() => {
              setIsModalOpen(false);
              setEditProperty(null);
            }}
            onSuccess={() => {
              setIsModalOpen(false);
              setEditProperty(null);
              broadcastRealtimeSync(SYNC_EVENTS.PROPERTIES, { action: 'saved' });
              fetchProperties();
            }}
            initialData={editProperty}
          />
        </Suspense>
      )}

      {/* Mandatory KYC Verification Modal for Owner */}
      {showKycModal && (
        <Suspense fallback={null}>
          <KycVerificationModal
            isOpen={showKycModal}
            onClose={() => setShowKycModal(false)}
            user={user}
            targetRole="owner"
            showToast={showToast}
            onVerificationSubmitted={(kycData) => {
              if (user) {
                user.kycVerification = kycData;
                if (!user.roleKycVerification) user.roleKycVerification = {};
                user.roleKycVerification.owner = kycData;
              }
            }}
          />
        </Suspense>
      )}

      {/* Decline / Revoke Agent Request Modal */}
      {rejectReasonModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 text-left">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <h4 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <AlertCircle size={18} className="text-rose-600" />
                Decline Agent Representation
              </h4>
              <button
                onClick={() => {
                  setRejectReasonModal(null);
                  setRejectionReasonText('');
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-slate-600 mb-4">
              Are you sure you want to decline or revoke selling rights for <strong>{rejectReasonModal.agent?.name}</strong> on <strong>{rejectReasonModal.project?.title || 'this property'}</strong>?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setRejectReasonModal(null);
                  setRejectionReasonText('');
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRejectPartnership}
                disabled={actionPartnershipId === rejectReasonModal._id}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors cursor-pointer"
              >
                {actionPartnershipId === rejectReasonModal._id ? 'Declining...' : 'Confirm Decline'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real-time Agent Request Notification Modal */}
      {newRequestNotification && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 text-left animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                <Award size={20} />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-base">New Agent Selling Request!</h4>
                <p className="text-xs text-slate-500">A Channel Partner wants to market your property</p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1.5 mb-4">
              <div>
                <span className="text-slate-500">Agent: </span>
                <strong className="text-slate-800">{newRequestNotification.agentName}</strong>
              </div>
              <div>
                <span className="text-slate-500">Property: </span>
                <strong className="text-slate-800">{newRequestNotification.projectTitle}</strong>
              </div>
              {newRequestNotification.message && (
                <div className="pt-1 text-slate-600 italic">
                  &ldquo;{newRequestNotification.message}&rdquo;
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setNewRequestNotification(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewRequestNotification(null);
                  handleTabChange('agents');
                }}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Award size={14} /> Review Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Set Token Amount Modal (Enable Booking) ── */}
      {tokenModalVisit && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 text-left">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <h4 className="font-bold text-slate-900 text-base flex items-center gap-2 text-emerald-700">
                <Check size={18} className="text-emerald-600" /> Set Token Amount
              </h4>
              <button
                type="button"
                onClick={() => {
                  setTokenModalVisit(null);
                  setTokenAmountInput('');
                }}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-xs">
              <div className="text-slate-500">
                Buyer: <strong className="text-slate-800">{tokenModalVisit.name || 'Buyer'}</strong>
              </div>
              <div className="text-slate-500">
                Property: <strong className="text-slate-800">{tokenModalVisit.propertyTitle || tokenModalVisit.propertyName || tokenModalVisit.projectName || 'Property'}</strong>
              </div>
            </div>

            <form onSubmit={handleSaveTokenAmount}>
              <div className="mb-5">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Token Amount (₹) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-slate-400 font-bold text-xs">₹</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={tokenAmountInput}
                    onChange={(e) => setTokenAmountInput(e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full pl-7 pr-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 focus:outline-none focus:border-emerald-600"
                    autoFocus
                  />
                </div>
                <p className="text-[0.7rem] text-slate-500 mt-1.5">
                  Setting this amount enables the buyer to view and pay the token amount directly from their account.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setTokenModalVisit(null);
                    setTokenAmountInput('');
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTokenAmount}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>{savingTokenAmount ? 'Saving...' : 'Set Token Amount'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Token Payment Invoice Modal */}
      {Boolean(invoiceBookingId) && (
        <Suspense fallback={null}>
          <BookingInvoiceModal
            isOpen={Boolean(invoiceBookingId)}
            bookingId={invoiceBookingId}
            onClose={() => setInvoiceBookingId(null)}
          />
        </Suspense>
      )}

      {/* ── Agent Performance Modal (Spec §10, §11) ── */}
      {performanceModalProperty && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 text-left">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h4 className="font-bold text-slate-900 text-base flex items-center gap-2 text-indigo-700">
                  <ShieldCheck size={18} /> Assigned Agent Performance
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Property: <strong className="text-slate-800">{performanceModalProperty.title || performanceModalProperty.name}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPerformanceModalProperty(null);
                  setAgentPerformanceData(null);
                }}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {performanceLoading ? (
              <div className="py-12 text-center text-slate-500 text-xs">
                <span className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin inline-block mr-2" />
                Loading agent CRM metrics...
              </div>
            ) : !agentPerformanceData ? (
              <div className="py-8 text-center text-slate-500 text-xs">
                No performance data found for this property.
              </div>
            ) : (
              <div className="space-y-4">
                {/* Agent Identity Card */}
                <div className="p-3 bg-indigo-50/60 rounded-xl border border-indigo-100 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[11px] text-slate-500 block">Assigned Agent</span>
                    <strong className="text-indigo-950 font-bold text-sm">
                      {agentPerformanceData.agent?.name || 'Agent Partner'}
                    </strong>
                    {agentPerformanceData.agent?.email && (
                      <div className="text-[11px] text-slate-500">{agentPerformanceData.agent.email}</div>
                    )}
                  </div>
                  {agentPerformanceData.agent?.phone && (
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block">Phone</span>
                      <strong className="text-slate-700">{agentPerformanceData.agent.phone}</strong>
                    </div>
                  )}
                </div>

                {/* 8 Specific Performance Metrics Grid (Spec §9, §10, §11) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Total Inquiries</span>
                    <strong className="text-lg font-black text-slate-900 mt-0.5 block">{agentPerformanceData.metrics?.totalInquiries || 0}</strong>
                  </div>
                  <div className="p-3 bg-blue-50 rounded-xl border border-blue-200 text-center">
                    <span className="text-[10px] uppercase font-bold text-blue-700 block">New Inquiries</span>
                    <strong className="text-lg font-black text-blue-800 mt-0.5 block">{agentPerformanceData.metrics?.newInquiries || 0}</strong>
                  </div>
                  <div className="p-3 bg-indigo-50 rounded-xl border border-indigo-200 text-center">
                    <span className="text-[10px] uppercase font-bold text-indigo-700 block">Contacted</span>
                    <strong className="text-lg font-black text-indigo-800 mt-0.5 block">{agentPerformanceData.metrics?.contactedBuyers || 0}</strong>
                  </div>
                  <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-center">
                    <span className="text-[10px] uppercase font-bold text-amber-700 block">Visits Sched.</span>
                    <strong className="text-lg font-black text-amber-800 mt-0.5 block">{agentPerformanceData.metrics?.scheduledVisits || 0}</strong>
                  </div>
                  <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-center">
                    <span className="text-[10px] uppercase font-bold text-emerald-700 block">Visits Done</span>
                    <strong className="text-lg font-black text-emerald-800 mt-0.5 block">{agentPerformanceData.metrics?.completedVisits || 0}</strong>
                  </div>
                  <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 text-center">
                    <span className="text-[10px] uppercase font-bold text-purple-700 block">Follow-ups</span>
                    <strong className="text-lg font-black text-purple-800 mt-0.5 block">{agentPerformanceData.metrics?.followUps || 0}</strong>
                  </div>
                  <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-center">
                    <span className="text-[10px] uppercase font-bold text-rose-700 block">Interested</span>
                    <strong className="text-lg font-black text-rose-800 mt-0.5 block">{agentPerformanceData.metrics?.interestedBuyers || 0}</strong>
                  </div>
                  <div className="p-3 bg-teal-50 rounded-xl border border-teal-200 text-center">
                    <span className="text-[10px] uppercase font-bold text-teal-700 block">Bookings</span>
                    <strong className="text-lg font-black text-teal-800 mt-0.5 block">{agentPerformanceData.metrics?.bookingsOrConversions || 0}</strong>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed italic bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  Note: The complete buyer CRM pipeline and lead communication are managed exclusively by the assigned agent. High-level metrics are tracked here for your review.
                </p>
              </div>
            )}

            <div className="flex justify-end pt-3 border-t border-slate-100 mt-4">
              <button
                type="button"
                onClick={() => {
                  setPerformanceModalProperty(null);
                  setAgentPerformanceData(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default OwnerDashboard;
