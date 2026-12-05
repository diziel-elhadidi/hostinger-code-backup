import { useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useDispatch, useSelector, shallowEqual } from "react-redux";
import type { AppDispatch, RootState } from "../store/store";

interface UseDetailPageOptions<T> {
  selector: (state: RootState) => {
    selectedItem: T | null;
    loading: boolean;
    error: string | null;
  };
  fetchAction: (id: number) => any;
  clearAction: () => any;
  backRoute: string;
  idParamName?: string;
}

const useDetailPage = <T,>({
  selector,
  fetchAction,
  clearAction,
  backRoute,
  idParamName = "id",
}: UseDetailPageOptions<T>) => {
  const params = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  
  // Memoize the selector result to prevent unnecessary re-renders
  const selectorResult = useSelector(selector, shallowEqual);
  const { selectedItem, loading, error } = selectorResult;

  const id = params[idParamName];

  useEffect(() => {
    dispatch(clearAction());
    if (id) {
      dispatch(fetchAction(+id));
    }
  }, [id, dispatch, fetchAction, clearAction]);

  const handleBack = () => {
    navigate(backRoute);
  };

  return {
    id,
    selectedItem,
    loading,
    error,
    handleBack,
  };
};

export default useDetailPage;

