import { useState, useEffect } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import api from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from './ui/tooltip';
import {
  Search,
  LayoutGrid,
  List,
  LayoutList as LayoutListIcon,
  Maximize2,
  Filter,
} from 'lucide-react';
import { CampaignCard } from './CampaignCard';
import { CampaignListView } from './CampaignListView';
import { CampaignCompactView } from './CampaignCompactView';
import { CampaignImmersiveView } from './CampaignImmersiveView';
import { StandardPageHeader } from './ui/layout/StandardPageHeader';

interface Campaign {
  id: string;
  name: string;
  status: 'active' | 'paused' | 'inactive';
  totalLeads: number;
  contactedLeads: number;
  successRate: number;
  dialingMethod: string;
  activeAgents: number;
  lastActivity: string;
  hasCallerId?: boolean;
  hasBlacklist?: boolean;
  hasWhitelist?: boolean;
  autoDialLevel?: string;
}

interface CampaignsProps {
  username: string;
  onSelectCampaign?: (campaign: Campaign) => void;
}

export function Campaigns({ username, onSelectCampaign }: CampaignsProps) {
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'compact' | 'immersive'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Get user campaigns from auth store
  const { getCampaignIds, getUser } = useAuthStore();
  const user = getUser();

  useEffect(() => {
    // Initialize with placeholders for allowed campaigns if available
    const campaignIds = getCampaignIds();

    if (campaignIds && campaignIds.length > 0) {
      // Create placeholder campaigns with loading state
      const placeholderCampaigns: Campaign[] = campaignIds.map(id => ({
        id: id,
        name: id.toUpperCase(), // Placeholder name
        status: 'paused', // Default status
        totalLeads: 0,
        contactedLeads: 0,
        successRate: 0,
        dialingMethod: 'Cargando...',
        activeAgents: 0,
        lastActivity: new Date().toISOString(),
        autoDialLevel: 'Cargando...',
      }));
      setCampaigns(placeholderCampaigns);
    }
  }, []);

  // Fetch campaigns data from backend API
  useEffect(() => {
    const fetchCampaignsData = async () => {
      try {
        console.log('[Campaigns] ========================================');
        console.log('[Campaigns] Authenticated User:', user?.name);
        console.log('[Campaigns] ========================================');

        // Get campaigns from authenticated user
        const campaignIds = getCampaignIds();

        // Validate campaigns
        if (!campaignIds || campaignIds.length === 0) {
          console.warn('[Campaigns] No campaigns available for user');
          setError('No campaigns assigned to your user');
          setLoading(false);
          return;
        }

        console.log('[Campaigns] Fetching data for campaigns:', campaignIds);

        // Fetch campaigns data from backend
        const campaignsResponse = await api.getCampaigns({ allowedCampaigns: campaignIds });

        if (campaignsResponse.success && campaignsResponse.data) {
          console.log('[Campaigns] Data received:', campaignsResponse.data.length);

          // Filter campaigns to only those assigned to user
          const userCampaignsData = campaignsResponse.data.filter((camp: any) =>
            campaignIds.includes(camp.campaign_id)
          );

          // Fetch progress for each campaign
          const transformedCampaigns: Campaign[] = await Promise.all(
            userCampaignsData.map(async (camp: any) => {
              try {
                // Fetch progress from backend
                const progressResponse = await api.getCampaignProgress(camp.campaign_id);

                const progressData = progressResponse.success && progressResponse.data
                  ? progressResponse.data
                  : { total: 0, avance: 0, porcentaje: 0 };

                // Determine flags
                const hasCallerId = !!(
                  camp.callerid_rotation_mode && camp.callerid_rotation_mode !== 'OFF'
                );

                const hasBlacklist = !!(
                  camp.use_internal_dnc === 'Y' ||
                  camp.use_campaign_dnc === 'Y' ||
                  camp.global_dnc_exists === 1 ||
                  camp.campaign_dnc_exists === 1
                );

                const hasWhitelist = !!(
                  camp.lead_filter_id &&
                  camp.lead_filter_id !== 'NONE'
                );

                return {
                  id: camp.campaign_id,
                  name: (camp.campaign_name || camp.campaign_id).toUpperCase(),
                  status: camp.active === 'Y' ? 'active' : (camp.active === 'N' ? 'paused' : 'inactive'),
                  totalLeads: progressData.total || 0,
                  contactedLeads: progressData.avance || 0,
                  successRate: progressData.porcentaje || 0,
                  dialingMethod: camp.dial_method || 'Auto',
                  activeAgents: 0,
                  lastActivity: new Date().toISOString(),
                  hasCallerId,
                  hasBlacklist,
                  hasWhitelist,
                  autoDialLevel: camp.auto_dial_level ? String(camp.auto_dial_level) : '0',
                };
              } catch (err) {
                console.error(`[Campaigns] Error fetching progress for ${camp.campaign_id}:`, err);
                return {
                  id: camp.campaign_id,
                  name: camp.campaign_name || camp.campaign_id,
                  status: camp.active === 'Y' ? 'active' : 'paused',
                  totalLeads: 0,
                  contactedLeads: 0,
                  successRate: 0,
                  dialingMethod: 'Auto',
                  activeAgents: 0,
                  lastActivity: new Date().toISOString(),
                  autoDialLevel: '0',
                };
              }
            })
          );

          setCampaigns(transformedCampaigns);
          setLoading(false);
        } else {
          console.error('[Campaigns] Failed to fetch campaigns:', campaignsResponse.error);
          setError('Failed to load campaigns data');
          setLoading(false);
        }
      } catch (err) {
        console.error('[Campaigns] Error fetching campaigns:', err);
        setError('Unexpected error loading campaigns');
        setLoading(false);
      }
    };

    fetchCampaignsData();
  }, []);

  const filteredCampaigns = campaigns.filter((campaign) => {
    const matchesSearch = campaign.name
      .toLowerCase()
      .includes(searchQuery.toLowerCase());
    const matchesStatus =
      statusFilter === 'all' || campaign.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="flex flex-col h-full bg-transparent">
      {/* Fixed Layout Top: Header and Filters */}
      <div className="flex-shrink-0 px-6 pt-4 space-y-4 pb-2">
        <StandardPageHeader
          title="Campañas"
          description="Gestione y supervise sus campañas de marcado"
          username={user?.name || username}
        />

        {/* Filters and Actions - clean layout */}
        <div className="flex flex-col sm:flex-row gap-4 items-center justify-between px-1">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <Input
                placeholder="Buscar campañas..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 bg-white/40 backdrop-blur-md border-slate-200/60 focus:bg-white focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10 transition-all rounded-xl shadow-sm hover:bg-white/60"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[160px] bg-white/40 backdrop-blur-md border-slate-200/60 rounded-xl shadow-sm hover:bg-white/60 transition-all focus:bg-white">
                <div className="flex items-center gap-2 text-slate-700">
                  <Filter className="w-3.5 h-3.5" />
                  <SelectValue placeholder="Estado" />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="active">Activas</SelectItem>
                <SelectItem value="paused">Pausadas</SelectItem>
                <SelectItem value="inactive">Inactivas</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <DropdownActions />
          </div>
        </div>
      </div>

      {/* Scrollable Content Area */}
      <div className="flex-1 overflow-y-auto p-6 min-h-0">
        {/* Content Area */}
        {filteredCampaigns.length === 0 && !loading ? (
          <div className="flex flex-col items-center justify-center p-12 bg-white/90 backdrop-blur-sm rounded-xl border border-slate-200 border-dashed">
            <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
              <Search className="w-8 h-8 text-slate-300" />
            </div>
            <h3 className="text-lg font-medium text-slate-900">No se encontraron campañas</h3>
            <p className="text-slate-500 text-center mt-1 mb-4 max-w-sm">
              No hay campañas que coincidan con tu búsqueda o filtros actuales.
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
            >
              Limpiar filtros
            </Button>
          </div>
        ) : (
          <div className="animate-in fade-in duration-500 slide-in-from-bottom-4">
            {viewMode === 'grid' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {filteredCampaigns.map((campaign) => (
                  <CampaignCard
                    key={campaign.id}
                    campaign={campaign}
                    onSelect={onSelectCampaign}
                  />
                ))}
              </div>
            )}

            {viewMode === 'list' && (
              <CampaignListView
                campaigns={filteredCampaigns}
                onSelectCampaign={onSelectCampaign}
              />
            )}

            {viewMode === 'compact' && (
              <CampaignCompactView
                campaigns={filteredCampaigns}
                onSelectCampaign={onSelectCampaign}
              />
            )}

            {viewMode === 'immersive' && (
              <CampaignImmersiveView
                campaigns={filteredCampaigns}
                onSelectCampaign={onSelectCampaign}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function DropdownActions() {
  return (
    <div className="hidden sm:block">
      {/* Placeholder for future actions */}
    </div>
  );
}
