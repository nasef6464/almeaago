package assessmenthttp

import (
	"errors"
	"net/http"
	"net/url"
	"strconv"

	"github.com/go-chi/chi/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

func (h *Handler) worksheet(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	values, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil || len(values["expectedRevision"]) != 1 || len(values["answerKey"]) > 1 || len(values) > 2 ||
		(len(values) == 2 && len(values["answerKey"]) != 1) {
		writeJSON(w, 400, map[string]string{"message": "طلب معاينة الورقة غير صالح"})
		return
	}
	rev, err := strconv.Atoi(values.Get("expectedRevision"))
	key := values.Get("answerKey")
	if err != nil || rev < 1 || (len(values["answerKey"]) == 1 && key != "true" && key != "false") {
		writeJSON(w, 400, map[string]string{"message": "طلب معاينة الورقة غير صالح"})
		return
	}
	result, err := h.service.TeacherWorksheet(r.Context(), a.User, chi.URLParam(r, "id"), rev, key == "true")
	switch {
	case errors.Is(err, assessment.ErrWorksheetTooLarge):
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"message": "الورقة أكبر من الحد المسموح (100 سؤال أو حد حجم المحتوى). قسّمها إلى مسودات أصغر."})
	case errors.Is(err, assessment.ErrWorksheetUnsupported):
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"message": "تحتوي المسودة على سؤال أو وسائط لا يمكن طباعتها بأمان حاليًا. لم تُحذف أي أسئلة."})
	case err != nil:
		writeError(w, err)
	default:
		writeJSON(w, http.StatusOK, map[string]any{"worksheet": result})
	}
}
